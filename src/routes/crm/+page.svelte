<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import { formatPhone, phoneHref } from '$lib/phone';
	import type { Lead, LeadResearchFinding, ResearchReviewStatus } from '$lib/types';
	import {
		PRODUCTS,
		PRODUCT_LABELS,
		businessTypeLabel,
		businessTypesFor,
		leadProduct,
		productLabel,
		type Product
	} from '$lib/products';
	import { onMount } from 'svelte';
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';

	let { data } = $props();

	const STATUSES = [
		'new',
		'researched',
		'reviewed',
		'prospect',
		'contacted',
		'followup_required',
		'demo_scheduled',
		'pilot',
		'closed_won',
		'customer',
		'closed_lost'
	] as const;

	const STATUS_LABELS: Record<string, string> = {
		new: 'New',
		researched: 'Researched',
		reviewed: 'Reviewed',
		prospect: 'Prospect',
		contacted: 'Contacted',
		followup_required: 'Follow-up',
		demo_scheduled: 'Demo Scheduled',
		pilot: 'Pilot',
		closed_won: 'Closed Won',
		customer: 'Customer',
		closed_lost: 'Closed Lost'
	};

	const STATUS_CLASS: Record<string, string> = {
		new: 'badge--new',
		researched: 'badge--researched',
		reviewed: 'badge--reviewed',
		prospect: 'badge--prospect',
		contacted: 'badge--contacted',
		followup_required: 'badge--followup',
		demo_scheduled: 'badge--demo',
		pilot: 'badge--won',
		closed_won: 'badge--won',
		customer: 'badge--customer',
		closed_lost: 'badge--lost'
	};

	let selectedLead = $state<Lead | null>(null);
	const CONTACTED_OR_LATER_STATUSES = new Set([
		'contacted',
		'followup_required',
		'demo_scheduled',
		'pilot',
		'closed_won',
		'customer',
		'closed_lost'
	]);
	let saving = $state(false);
	let salesFormDirty = $state(false);
	let saveMessage = $state<string | null>(null);
	let generatingScript = $state(false);
	let scriptMessage = $state<string | null>(null);
	let researching = $state(false);
	let findingContact = $state(false);
	let contactMessage = $state<string | null>(null);
	let researchMessage = $state<string | null>(null);
	let reviewingFindingId = $state<string | null>(null);
	let researchFindings = $derived<LeadResearchFinding[]>(data.researchFindings);

	let showAddModal = $state(false);
	let addSaving = $state(false);
	let addError = $state<string | null>(null);
	let newLeadProduct = $state<Product>('dialtone_menu');

	function openAddModal() {
		showAddModal = true;
		addError = null;
		newLeadProduct = 'dialtone_menu';
	}

	function closeAddModal() {
		showAddModal = false;
		addError = null;
	}

	// ── Filtering ─────────────────────────────────────────────────────────────
	let search = $state('');
	let filterStatus = $state('');
	let filterCity = $state('');
	let filterBusinessType = $state('');
	let filterProduct = $state<'' | Product>('');
	type OutreachFilter = '' | 'yes' | 'no';
	let filterPhoned = $state<OutreachFilter>('');
	let filterEmailed = $state<OutreachFilter>('');
	type OutreachSortField = 'called' | 'emailed';
	type SortDirection = 'ascending' | 'descending';
	let outreachSort = $state<{ field: OutreachSortField; direction: SortDirection } | null>(null);
	let currentPage = $state(1);
	const PAGE_SIZE = 50;

	const cities = $derived.by(() => {
		return data.leads
			.map((lead) => lead.city?.trim())
			.filter((value): value is string => Boolean(value))
			.reduce<{ value: string; label: string }[]>((options, city) => {
				const value = city.toLocaleLowerCase();
				const existingIndex = options.findIndex((option) => option.value === value);
				if (existingIndex === -1) return [...options, { value, label: city }];

				const existing = options[existingIndex];
				if (existing.label !== existing.label.toLocaleUpperCase() || city === city.toLocaleUpperCase()) {
					return options;
				}
				return options.with(existingIndex, { value, label: city });
			}, [])
			.sort((left, right) => left.label.localeCompare(right.label));
	});

	const businessTypes = $derived.by(() => {
		return data.leads
			.filter((lead) => !filterProduct || leadProduct(lead) === filterProduct)
			.map((lead) => lead.business_type?.trim())
			.filter((value): value is string => Boolean(value))
			.reduce<string[]>((values, type) => (values.includes(type) ? values : [...values, type]), [])
			.map((value) => ({ value, label: businessTypeLabel(value) }))
			.sort((left, right) => left.label.localeCompare(right.label));
	});

	const filteredLeads = $derived.by(() => {
		return data.leads.filter((lead) => {
			if (search && !lead.business_name.toLowerCase().includes(search.toLowerCase())) return false;
			if (filterProduct && leadProduct(lead) !== filterProduct) return false;
			if (filterStatus && lead.status !== filterStatus) return false;
			if (filterCity && lead.city?.trim().toLocaleLowerCase() !== filterCity) return false;
			if (filterBusinessType && (lead.business_type ?? '') !== filterBusinessType) return false;
			if (filterPhoned && Boolean(lead.called) !== (filterPhoned === 'yes')) return false;
			if (filterEmailed && Boolean(lead.emailed) !== (filterEmailed === 'yes')) return false;
			return true;
		});
	});
	const sortedLeads = $derived.by(() => {
		const sort = outreachSort;
		if (!sort) return filteredLeads;

		return filteredLeads.toSorted((left, right) => {
			const comparison = Number(Boolean(left[sort.field])) - Number(Boolean(right[sort.field]));
			return sort.direction === 'ascending' ? comparison : -comparison;
		});
	});
	const totalPages = $derived(Math.max(1, Math.ceil(sortedLeads.length / PAGE_SIZE)));
	const pageNumbers = $derived(Array.from({ length: totalPages }, (_, index) => index + 1));
	const pageStart = $derived((currentPage - 1) * PAGE_SIZE);
	const pageEnd = $derived(Math.min(pageStart + PAGE_SIZE, sortedLeads.length));
	const paginatedLeads = $derived(sortedLeads.slice(pageStart, pageEnd));
	const hasActiveFilters = $derived(Boolean(
		search || filterProduct || filterStatus || filterCity || filterBusinessType || filterPhoned || filterEmailed
	));

	function resetPage() {
		currentPage = 1;
	}

	function changeProductFilter() {
		if (filterProduct && filterBusinessType && !businessTypesFor(filterProduct).includes(filterBusinessType)) {
			filterBusinessType = '';
		}
		resetPage();
	}

	function resetFilters() {
		search = '';
		filterProduct = '';
		filterStatus = '';
		filterCity = '';
		filterBusinessType = '';
		filterPhoned = '';
		filterEmailed = '';
		outreachSort = null;
		currentPage = 1;
	}

	function toggleOutreachSort(field: OutreachSortField) {
		if (outreachSort?.field !== field) {
			outreachSort = { field, direction: 'ascending' };
		} else if (outreachSort.direction === 'ascending') {
			outreachSort = { field, direction: 'descending' };
		} else {
			outreachSort = null;
		}
		currentPage = 1;
	}

	function openPanel(lead: Lead) {
		selectedLead = { ...lead };
		salesFormDirty = false;
		saveMessage = null;
		scriptMessage = null;
		researchMessage = null;
		contactMessage = null;
	}

	function closePanel() {
		if (salesFormDirty && !window.confirm('Discard unsaved changes?')) return;
		selectedLead = null;
		salesFormDirty = false;
		saveMessage = null;
		scriptMessage = null;
		researchMessage = null;
		contactMessage = null;
	}

	/** Mirrors personLinkedInUrl in $lib/server/apollo: a linkedin.com/in/ profile switches Find to Enrich. */
	const hasPersonLinkedIn = (lead: Lead) => /linkedin\.com\/in\/[^/]+/i.test(lead.linkedin_url ?? '');

	/** Apollo decision-maker findings use contact_* categories; the rest come from restaurant research. */
	const isContactFinding = (finding: LeadResearchFinding) => finding.category.startsWith('contact_');

	const selectedLeadFindings = $derived(
		selectedLead
			? researchFindings.filter((finding) => finding.lead_id === selectedLead!.lead_id)
			: []
	);
	const selectedResearchFindings = $derived(selectedLeadFindings.filter((finding) => !isContactFinding(finding)));
	const selectedContactFindings = $derived(selectedLeadFindings.filter(isContactFinding));

	async function findContact() {
		if (!selectedLead) return;
		findingContact = true;
		contactMessage = null;
		const body = new FormData();
		body.set('lead_id', selectedLead.lead_id);

		try {
			const response = await fetch('?/findContact', { method: 'POST', body });
			const result = deserialize(await response.text()) as {
				type?: string;
				data?: { findings?: LeadResearchFinding[]; message?: string };
			};
			if (result.type === 'success' && result.data?.findings) {
				researchFindings = [...result.data.findings, ...researchFindings];
				contactMessage = `Found ${result.data.findings.length} items to review`;
			} else {
				contactMessage = result.data?.message ?? `Unable to find a contact (HTTP ${response.status})`;
			}
		} catch (contactError) {
			contactMessage = contactError instanceof Error
				? `Unable to find a contact: ${contactError.message}`
				: 'Unable to find a contact';
		} finally {
			findingContact = false;
		}
	}

	async function researchRestaurant() {
		if (!selectedLead) return;
		researching = true;
		researchMessage = null;
		const body = new FormData();
		body.set('lead_id', selectedLead.lead_id);

		try {
			const response = await fetch('?/researchRestaurant', { method: 'POST', body });
			const result = deserialize(await response.text()) as {
				type?: string;
				data?: { findings?: LeadResearchFinding[]; message?: string };
			};
			if (result.type === 'success' && result.data?.findings) {
				researchFindings = [
					...result.data.findings,
					...researchFindings.filter((finding) => finding.run_id !== result.data!.findings![0]?.run_id)
				];
				researchMessage = `Found ${result.data.findings.length} items to review`;
			} else {
				researchMessage = result.data?.message ?? `Unable to research restaurant (HTTP ${response.status})`;
			}
		} catch (researchError) {
			researchMessage = researchError instanceof Error
				? `Unable to research restaurant: ${researchError.message}`
				: 'Unable to research restaurant';
		} finally {
			researching = false;
		}
	}

	async function reviewFinding(finding: LeadResearchFinding, reviewStatus: ResearchReviewStatus) {
		reviewingFindingId = finding.finding_id;
		const contact = isContactFinding(finding);
		const report = (message: string) => {
			if (contact) contactMessage = message;
			else researchMessage = message;
		};
		report('');
		const body = new FormData();
		body.set('finding_id', finding.finding_id);
		body.set('review_status', reviewStatus);

		try {
			const response = await fetch('?/reviewResearchFinding', { method: 'POST', body });
			const result = deserialize(await response.text()) as {
				type?: string;
				data?: { message?: string; applied?: { field: string; value: string } };
			};
			if (result.type === 'success') {
				finding.review_status = reviewStatus;
				const applied = result.data?.applied;
				if (applied && selectedLead?.lead_id === finding.lead_id) {
					selectedLead = { ...selectedLead, [applied.field]: applied.value };
					const index = data.leads.findIndex((lead) => lead.lead_id === finding.lead_id);
					if (index !== -1) data.leads[index] = { ...data.leads[index], [applied.field]: applied.value };
				}
				report(reviewStatus === 'approved'
					? applied ? 'Approved and saved to the lead' : 'Finding approved'
					: 'Finding rejected');
			} else {
				report(result.data?.message ?? `Unable to review finding (HTTP ${response.status})`);
			}
		} catch (reviewError) {
			report(reviewError instanceof Error ? reviewError.message : 'Unable to review finding');
		} finally {
			reviewingFindingId = null;
		}
	}

	async function generateScript() {
		if (!selectedLead) return;
		generatingScript = true;
		scriptMessage = null;
		const body = new FormData();
		body.set('lead_id', selectedLead.lead_id);

		try {
			const response = await fetch('?/generateScript', { method: 'POST', body });
			const responseText = await response.text();
			const result = deserialize(responseText) as { type?: string; data?: { call_script?: string; message?: string } };
			if (result.type === 'success' && result.data?.call_script) {
				selectedLead.call_script = result.data.call_script;
				const index = data.leads.findIndex((lead) => lead.lead_id === selectedLead!.lead_id);
				if (index !== -1) data.leads[index].call_script = result.data.call_script;
				scriptMessage = 'Generated and saved';
			} else {
				scriptMessage = result.data?.message ?? `Unable to generate script (HTTP ${response.status})`;
			}
		} catch (generationError) {
			scriptMessage = generationError instanceof Error
				? `Unable to generate script: ${generationError.message}`
				: 'Unable to generate script';
		} finally {
			generatingScript = false;
		}
	}

	function flag(val: boolean | null) {
		if (val === null || val === undefined) return '—';
		return val ? 'Yes' : 'No';
	}

	// The dial bridge is a per-workstation daemon (developer/kdeconnect-bridge.mjs)
	// that places the call through a paired phone. Ask it once on load rather than
	// per click: preventDefault() only stops a link while the click handler is
	// still on the stack, so the answer has to be in hand before the click, and a
	// workstation without the bridge would otherwise wait out a timeout every time.
	let bridgeReady = $state(false);

	onMount(() => {
		const controller = new AbortController();
		const tid = setTimeout(() => controller.abort(), 1500);
		// Any answer at all means something is listening. The status is deliberately
		// ignored: a bridge predating /health returns 404 and still dials, and a
		// bridge whose phone is unreachable is better answered by its own error
		// below than by silently routing to a tel: handler that may not exist.
		fetch('http://localhost:8765/health', { signal: controller.signal })
			.then(() => { bridgeReady = true; })
			.catch(() => { bridgeReady = false; })
			.finally(() => clearTimeout(tid));
		return () => { clearTimeout(tid); controller.abort(); };
	});

	// No bridge: leave the click alone and let the OS handle the tel: link —
	// Phone Link, Skype or Teams on Windows, FaceTime on macOS. Linux usually
	// registers no handler at all, which is what the bridge is for.
	function dialPhone(e: MouseEvent, telHref: string) {
		if (!bridgeReady) return;
		e.preventDefault();

		const number = encodeURIComponent(telHref.replace('tel:', ''));
		fetch(`http://localhost:8765/dial?number=${number}`)
			.then((res) => { if (!res.ok) window.location.href = telHref; })
			.catch(() => { window.location.href = telHref; });
	}
</script>

<svelte:head>
	<title>CRM — ByteStreams</title>
</svelte:head>

<Nav user={data.user} />

<main class="crm-layout">
	<div class="crm-header">
		<h1>Lead Pipeline</h1>
		<span class="crm-count">{filteredLeads.length} of {data.leads.length} leads</span>
		<button class="btn-add-lead" onclick={openAddModal}>+ Add Lead</button>
	</div>

	<div class="crm-toolbar">
		<input
			class="crm-search"
			type="search"
			placeholder="Search business name…"
			bind:value={search}
			oninput={resetPage}
			aria-label="Search by business name"
		/>
		<button
			type="button"
			class="btn-reset-filters"
			disabled={!hasActiveFilters}
			onclick={resetFilters}
		>
			Reset
		</button>
	</div>

	<div class="crm-table-wrap">
		<table class="crm-table">
			<thead>
				<tr>
					<th class="th-plain">Business</th>
					<th>
						<div class="th-filter">
							<span>Product</span>
							<select bind:value={filterProduct} onchange={changeProductFilter} aria-label="Filter by product">
								<option value="">All</option>
								{#each PRODUCTS as product (product)}
									<option value={product}>{PRODUCT_LABELS[product]}</option>
								{/each}
							</select>
						</div>
					</th>
					<th>
						<div class="th-filter">
							<span>Business Type</span>
							<select bind:value={filterBusinessType} onchange={resetPage} aria-label="Filter by business type">
								<option value="">All</option>
								{#each businessTypes as type (type.value)}
									<option value={type.value}>{type.label}</option>
								{/each}
							</select>
						</div>
					</th>
					<th>
						<div class="th-filter">
							<span>City</span>
							<select bind:value={filterCity} onchange={resetPage} aria-label="Filter by city">
								<option value="">All</option>
								{#each cities as city (city.value)}
									<option value={city.value}>{city.label}</option>
								{/each}
							</select>
						</div>
					</th>
					<th class="th-plain">Phone</th>
					<th>
						<div class="th-filter">
							<span>Status</span>
							<select bind:value={filterStatus} onchange={resetPage} aria-label="Filter by status">
								<option value="">All</option>
								{#each STATUSES as s (s)}
									<option value={s}>{STATUS_LABELS[s]}</option>
								{/each}
							</select>
						</div>
					</th>
					<th aria-sort={outreachSort?.field === 'called' ? outreachSort.direction : 'none'}>
						<div class="th-filter">
							<button class="th-sort" type="button" onclick={() => toggleOutreachSort('called')}>
								PHONED
							</button>
							<select bind:value={filterPhoned} onchange={resetPage} aria-label="Filter by phoned">
								<option value="">All</option>
								<option value="yes">Yes</option>
								<option value="no">No</option>
							</select>
						</div>
					</th>
					<th aria-sort={outreachSort?.field === 'emailed' ? outreachSort.direction : 'none'}>
						<div class="th-filter">
							<button class="th-sort" type="button" onclick={() => toggleOutreachSort('emailed')}>
								EMAILED
							</button>
							<select bind:value={filterEmailed} onchange={resetPage} aria-label="Filter by emailed">
								<option value="">All</option>
								<option value="yes">Yes</option>
								<option value="no">No</option>
							</select>
						</div>
					</th>
					<th class="col-edit"></th>
				</tr>
			</thead>
			<tbody>
				{#each paginatedLeads as lead (lead.lead_id)}
					<tr class="crm-row" class:crm-row--selected={selectedLead?.lead_id === lead.lead_id}>
						<td class="crm-name">{lead.business_name}</td>
						<td class="crm-meta">{productLabel(lead.product)}</td>
						<td class="crm-meta">{businessTypeLabel(lead.business_type)}</td>
						<td class="crm-meta">{lead.city ?? '—'}</td>
						<td class="crm-phone">
							{#if lead.phone && phoneHref(lead.phone)}
								{@const tel = phoneHref(lead.phone)!}
								<a class="phone-link" href={tel} onclick={(e) => dialPhone(e, tel)}>{formatPhone(lead.phone)}</a>
							{:else}
								{lead.phone ?? '—'}
							{/if}
						</td>
						<td class="crm-status">
							<span class="badge {STATUS_CLASS[lead.status] ?? ''}">
								{STATUS_LABELS[lead.status] ?? lead.status}
							</span>
						</td>
						<td class="crm-flag" data-label="Phoned">{lead.called ? 'Yes' : 'No'}</td>
						<td class="crm-flag" data-label="Emailed">{lead.emailed ? 'Yes' : 'No'}</td>
						<td class="col-edit">
							<button class="btn-edit" onclick={() => openPanel(lead)}>Edit</button>
						</td>
					</tr>
				{:else}
					<tr><td colspan="9" class="crm-empty">No leads match the current filters.</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if filteredLeads.length > 0}
		<nav class="crm-pagination" aria-label="Lead pagination">
			<span class="pagination-summary">Showing {pageStart + 1}–{pageEnd} of {filteredLeads.length}</span>
			<div class="pagination-controls">
				<button type="button" onclick={() => currentPage -= 1} disabled={currentPage === 1}>Previous</button>
				<label>
					<span>Page</span>
					<select bind:value={currentPage} aria-label="Current page">
						{#each pageNumbers as page (page)}
							<option value={page}>{page}</option>
						{/each}
					</select>
					<span>of {totalPages}</span>
				</label>
				<button type="button" onclick={() => currentPage += 1} disabled={currentPage === totalPages}>Next</button>
			</div>
		</nav>
	{/if}
</main>

{#if showAddModal}
	<!-- Add Lead modal -->
	<div class="panel-backdrop" onclick={closeAddModal} role="presentation"></div>
	<div class="edit-panel" aria-label="Add new lead" role="dialog" aria-modal="true">
		<div class="panel-header">
			<h2>Add New Lead</h2>
			<button class="btn-close" onclick={closeAddModal} aria-label="Close">✕</button>
		</div>
		<p class="required-note"><span class="req">*</span> Required field</p>
		<form
			method="POST"
			action="?/create"
			use:enhance={() => {
				addSaving = true;
				addError = null;
				return async ({ result, update }) => {
					addSaving = false;
					if (result.type === 'success') {
						showAddModal = false;
						await invalidateAll();
					} else if (result.type === 'failure') {
						addError = (result.data as { message?: string } | undefined)?.message ?? 'Failed to save.';
					} else {
						addError = 'Something went wrong.';
					}
					await update({ reset: false });
				};
			}}
		>
			<label class="field-row field-row--inline">
				<span>Product</span>
				<select name="product" bind:value={newLeadProduct}>
					{#each PRODUCTS as product (product)}
						<option value={product}>{PRODUCT_LABELS[product]}</option>
					{/each}
				</select>
			</label>

			<label class="field-row">
				<span><span class="req">*</span> Business Name</span>
				<input type="text" name="business_name" required autocomplete="off" />
			</label>

			<label class="field-row">
				<span><span class="req">*</span> City</span>
				<input type="text" name="city" required autocomplete="off" />
			</label>

			<label class="field-row">
				<span><span class="req">*</span> State</span>
				<input type="text" name="state" required placeholder="TX" maxlength="100" autocomplete="off" />
			</label>

			<label class="field-row">
				<span>Phone</span>
				<input type="tel" name="phone" />
			</label>

			<label class="field-row">
				<span>Address</span>
				<input type="text" name="address" />
			</label>

			<label class="field-row">
				<span>Contact Name</span>
				<input type="text" name="contact_name" />
			</label>

			<label class="field-row">
				<span>Contact Phone</span>
				<input type="tel" name="contact_phone" />
			</label>

			<label class="field-row">
				<span>Email</span>
				<input type="email" name="email" />
			</label>

			<label class="field-row">
				<span>LinkedIn</span>
				<input type="url" name="linkedin_url" placeholder="https://www.linkedin.com/company/…" />
			</label>

			<label class="field-row">
				<span>Website URL</span>
				<input type="url" name="website_url" placeholder="https://…" />
			</label>

			<label class="field-row field-row--inline">
				<span>{newLeadProduct === 'dialtone_med' ? 'Organization type' : 'Business type'}</span>
				<select name="business_type">
					<option value="">Unknown</option>
					{#each businessTypesFor(newLeadProduct) as businessType (businessType)}
						<option value={businessType}>{businessTypeLabel(businessType)}</option>
					{/each}
				</select>
			</label>

			{#if newLeadProduct === 'dialtone_med'}
				<p class="form-note">Store organization prospect details only. Do not enter patient information, Tax IDs, or provider credential evidence in the CRM.</p>
				<label class="field-row">
					<span>Clinical specialty</span>
					<input type="text" name="clinical_specialty" maxlength="120" placeholder="e.g. cardiology or oncology" />
				</label>
				<label class="field-row">
					<span>NPI</span>
					<input type="text" name="npi" inputmode="numeric" pattern="[0-9]{10}" maxlength="10" placeholder="10-digit NPI" />
				</label>
				<label class="field-row field-row--inline">
					<span>NPI entity type</span>
					<select name="npi_entity_type">
						<option value="">Unknown</option>
						<option value="organization">Organization</option>
						<option value="individual">Individual</option>
					</select>
				</label>
			{/if}

			<label class="field-row">
				<span>Notes</span>
				<textarea name="notes" rows="4"></textarea>
			</label>

			{#if addError}
				<p class="add-error">{addError}</p>
			{/if}

			<div class="panel-actions">
				<button type="submit" class="btn-save" disabled={addSaving}>
					{addSaving ? 'Saving…' : 'Add Lead'}
				</button>
				<button type="button" class="btn-cancel" onclick={closeAddModal}>Cancel</button>
			</div>
		</form>
	</div>
{/if}

{#if selectedLead}
	<!-- Slide-in edit panel -->
	<div class="panel-backdrop" onclick={closePanel} role="presentation"></div>
	<aside class="edit-panel" aria-label="Edit lead">
		<div class="panel-header">
			<div class="panel-title">
				<h2>{selectedLead.business_name}</h2>
				{#if selectedLead.call_script?.trim()}
					<span class="script-generated-badge">Call Script Generated</span>
				{/if}
			</div>
			<button class="btn-close" onclick={closePanel} aria-label="Close">✕</button>
		</div>

		<!-- Read-only scraper data -->
		<section class="panel-section">
			<h3>Lead Info <span class="readonly-tag">read-only</span></h3>
			<dl class="field-list">
				<dt>Product</dt><dd>{productLabel(selectedLead.product)}</dd>
				<dt>Phone</dt>
				<dd>
					{#if selectedLead.phone && phoneHref(selectedLead.phone)}
						{@const tel = phoneHref(selectedLead.phone)!}
						<a class="phone-link" href={tel} onclick={(e) => dialPhone(e, tel)}>{formatPhone(selectedLead.phone)}</a>
					{:else}
						{selectedLead.phone ?? '—'}
					{/if}
				</dd>
				<dt>Address</dt><dd>{selectedLead.address ?? '—'}</dd>
				<dt>City</dt><dd>{selectedLead.city ?? '—'}</dd>
				{#if selectedLead.product === 'dialtone_med'}
					<dt>Clinical specialty</dt><dd>{selectedLead.clinical_specialty ?? '—'}</dd>
					<dt>NPI</dt><dd>{selectedLead.npi ?? '—'}</dd>
					<dt>NPI entity type</dt><dd>{selectedLead.npi_entity_type ?? '—'}</dd>
				{:else}
					<dt>Price</dt><dd>{selectedLead.price_range ?? '—'}</dd>
					<dt>Yelp Rating</dt><dd>{selectedLead.yelp_rating != null ? `${selectedLead.yelp_rating} ★ (${selectedLead.yelp_review_count ?? 0} reviews)` : '—'}</dd>
					<dt>Delivery</dt><dd>{flag(selectedLead.offers_delivery)}</dd>
					<dt>Pickup</dt><dd>{flag(selectedLead.offers_pickup)}</dd>
					<dt>Marketplace</dt><dd>{selectedLead.marketplace_providers ?? '—'}</dd>
					<dt>First-Party</dt><dd>{selectedLead.first_party_ordering ?? '—'}</dd>
				{/if}
			</dl>
		</section>

		{#if selectedLead.product !== 'dialtone_med'}
		<section class="panel-section research-section">
			<div class="research-heading">
				<div>
					<h3>Restaurant Research</h3>
					<span class="research-autosave">Saved automatically</span>
				</div>
				<button
					type="button"
					class="btn-research"
					disabled={researching || !selectedLead.website_url?.trim()}
					onclick={researchRestaurant}
				>
					{researching ? 'Researching…' : 'Research Restaurant'}
				</button>
			</div>
			{#if researchMessage}
				<p class:script-error={researchMessage.startsWith('Unable')} class="research-message" aria-live="polite">{researchMessage}</p>
			{/if}
			{#if selectedResearchFindings.length > 0}
				<ul class="research-list">
					{#each selectedResearchFindings as finding (finding.finding_id)}
						<li class="research-item">
							<div class="research-copy">
								<span class="research-category">{finding.category.replaceAll('_', ' ')}</span>
								<a href={finding.value} target="_blank" rel="noopener noreferrer">{finding.value}</a>
								<span class="research-source">Source: <a href={finding.source_url} target="_blank" rel="noopener noreferrer">official website</a> · {Math.round(finding.confidence * 100)}% confidence</span>
							</div>
							<div class="research-review">
								<span class="review-status review-status--{finding.review_status}">{finding.review_status}</span>
								<button type="button" title="Approve finding" aria-label="Approve finding" disabled={reviewingFindingId === finding.finding_id} onclick={() => reviewFinding(finding, 'approved')}>✓</button>
								<button type="button" title="Reject finding" aria-label="Reject finding" disabled={reviewingFindingId === finding.finding_id} onclick={() => reviewFinding(finding, 'rejected')}>✕</button>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="research-empty">No saved findings.</p>
			{/if}
		</section>
		{/if}

		<section class="panel-section research-section">
			<div class="research-heading">
				<div>
					<h3>Decision Maker</h3>
					<span class="research-autosave">Apollo · 1 credit per email found · no phone numbers</span>
				</div>
				<button
					type="button"
					class="btn-research"
					disabled={findingContact || (!selectedLead.website_url?.trim() && !selectedLead.contact_name?.trim() && !hasPersonLinkedIn(selectedLead))}
					onclick={findContact}
				>
					{findingContact ? 'Searching…' : selectedLead.contact_name?.trim() || hasPersonLinkedIn(selectedLead) ? 'Enrich Contact' : 'Find Contact'}
				</button>
			</div>
			{#if contactMessage}
				<p class:script-error={contactMessage.startsWith('Unable')} class="research-message" aria-live="polite">{contactMessage}</p>
			{/if}
			{#if selectedContactFindings.length > 0}
				<ul class="research-list">
					{#each selectedContactFindings as finding (finding.finding_id)}
						<li class="research-item">
							<div class="research-copy">
								<span class="research-category">{finding.category.replace('contact_', '')}</span>
								{#if finding.category === 'contact_email'}
									<a href="mailto:{finding.value}">{finding.value}</a>
								{:else if finding.category === 'contact_linkedin'}
									<a href={finding.value} target="_blank" rel="noopener noreferrer">{finding.value}</a>
								{:else}
									<span class="research-value">{finding.value}</span>
								{/if}
								<span class="research-source">Source: <a href={finding.source_url} target="_blank" rel="noopener noreferrer">Apollo</a> · {Math.round(finding.confidence * 100)}% confidence</span>
							</div>
							<div class="research-review">
								<span class="review-status review-status--{finding.review_status}">{finding.review_status}</span>
								<button type="button" title="Approve and save to lead" aria-label="Approve finding" disabled={reviewingFindingId === finding.finding_id} onclick={() => reviewFinding(finding, 'approved')}>✓</button>
								<button type="button" title="Reject finding" aria-label="Reject finding" disabled={reviewingFindingId === finding.finding_id} onclick={() => reviewFinding(finding, 'rejected')}>✕</button>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="research-empty">No decision maker found yet.</p>
			{/if}
		</section>

		<!-- Editable sales fields -->
		<section class="panel-section">
			<h3>Sales Info</h3>
			<form
				method="POST"
				action="?/update"
				novalidate
				oninput={() => { salesFormDirty = true; }}
				use:enhance={() => {
					saving = true;
					saveMessage = null;
					return async ({ result, update }) => {
						saving = false;
						if (result.type === 'success') {
							salesFormDirty = false;
							saveMessage = 'Saved';
							await invalidateAll();
							return;
						}
						saveMessage = 'Error saving';
						await update({ reset: false });
					};
				}}
			>
				<input type="hidden" name="lead_id" value={selectedLead.lead_id} />

				<label class="field-row">
					<span>Status</span>
					<select name="status" bind:value={selectedLead.status}>
{#each STATUSES as s (s)}
							<option value={s}>{STATUS_LABELS[s]}</option>
						{/each}
					</select>
				</label>

				{#if CONTACTED_OR_LATER_STATUSES.has(selectedLead.status)}
					<div class="activity-checkboxes">
						<label>
							<input type="checkbox" name="emailed" value="true" bind:checked={selectedLead.emailed} />
							Emailed
						</label>
						<label>
							<input type="checkbox" name="called" value="true" bind:checked={selectedLead.called} />
							Called
						</label>
					</div>
				{/if}

				<label class="field-row">
					<span>Contact name</span>
					<input type="text" name="contact_name" bind:value={selectedLead.contact_name} />
				</label>

				<div class="field-row contact-phone-field">
					<label class="field-row" style="margin-bottom:0">
						<span>Contact phone</span>
						<input type="tel" name="contact_phone" bind:value={selectedLead.contact_phone} />
					</label>
					{#if selectedLead.contact_phone && phoneHref(selectedLead.contact_phone)}
						{@const contactTel = phoneHref(selectedLead.contact_phone)!}
						<a
							href={contactTel}
							class="phone-action"
							aria-label="Call contact"
							onclick={(e) => dialPhone(e, contactTel)}
						>Call</a>
					{/if}
				</div>

				<label class="field-row">
					<span>Email</span>
					<input type="email" name="email" bind:value={selectedLead.email} />
				</label>

				<div class="field-row">
					<label class="field-row" style="margin-bottom:0">
						<span>LinkedIn</span>
						<input
							type="url"
							name="linkedin_url"
							bind:value={selectedLead.linkedin_url}
							placeholder="https://www.linkedin.com/company/…"
						/>
					</label>
					{#if selectedLead.linkedin_url?.startsWith('https://')}
						<a
							href={selectedLead.linkedin_url}
							target="_blank"
							rel="noopener noreferrer"
							class="website-link"
						>Open ↗</a>
					{/if}
				</div>

				<div class="field-row">
					<label class="field-row" style="margin-bottom:0">
						<span>Website</span>
						<input
							type="url"
							name="website_url"
							bind:value={selectedLead.website_url}
							placeholder="https://…"
						/>
					</label>
					{#if selectedLead.website_url}
						<a
							href={selectedLead.website_url}
							target="_blank"
							rel="noopener noreferrer"
							class="website-link"
						>Open ↗</a>
					{/if}
				</div>

				<label class="field-row">
					<span>Notes</span>
					<textarea name="notes" rows="15" maxlength="5000" style="resize: vertical; overflow-y: auto; min-height: 200px;" bind:value={selectedLead.notes}></textarea>
				</label>

				{#if selectedLead.product !== 'dialtone_med'}
				<div class="field-row call-script-field">
					<div class="call-script-heading">
						<span>AI Call Script</span>
						<div class="call-script-action">
							{#if scriptMessage}
								<span class:script-error={!scriptMessage.includes('saved')} class="script-message" aria-live="polite">{scriptMessage}</span>
							{/if}
							<button
								type="button"
								class="btn-generate"
								disabled={generatingScript || !['researched', 'reviewed'].includes(selectedLead.status)}
								onclick={generateScript}
							>
								{generatingScript ? 'Generating…' : 'Generate Script'}
							</button>
						</div>
					</div>
					<textarea
						name="call_script"
						rows="18"
						maxlength="15000"
						placeholder="Set the status to Researched or Reviewed, save it, then generate a personalized script."
						bind:value={selectedLead.call_script}
					></textarea>
				</div>
				{/if}

				<label class="field-row field-row--inline">
					<span>{selectedLead.product === 'dialtone_med' ? 'Organization type' : 'Business type'}</span>
					<select
						name="business_type"
						value={selectedLead.business_type ?? ''}
						onchange={(e) => { selectedLead!.business_type = (e.currentTarget as HTMLSelectElement).value || null; }}
					>
						<option value="">Unknown</option>
						{#each businessTypesFor(leadProduct(selectedLead)) as businessType (businessType)}
							<option value={businessType}>{businessTypeLabel(businessType)}</option>
						{/each}
					</select>
				</label>

				{#if selectedLead.product === 'dialtone_med'}
					<p class="form-note">This is prospect qualification only. Keep patient data, Tax IDs, and credential evidence out of the CRM.</p>
					<label class="field-row">
						<span>Clinical specialty</span>
						<input type="text" name="clinical_specialty" maxlength="120" bind:value={selectedLead.clinical_specialty} />
					</label>
					<label class="field-row">
						<span>NPI</span>
						<input type="text" name="npi" inputmode="numeric" pattern="[0-9]{10}" maxlength="10" bind:value={selectedLead.npi} />
					</label>
					<label class="field-row field-row--inline">
						<span>NPI entity type</span>
						<select name="npi_entity_type" bind:value={selectedLead.npi_entity_type}>
							<option value={null}>Unknown</option>
							<option value="organization">Organization</option>
							<option value="individual">Individual</option>
						</select>
					</label>
				{:else}
				<label class="field-row field-row--inline">
					<span>Michelin</span>
					<select
						name="michelin_rating"
						value={selectedLead.michelin_rating ?? ''}
						onchange={(e) => { selectedLead!.michelin_rating = (e.currentTarget as HTMLSelectElement).value || null; }}
					>
						<option value="">None</option>
						<option value="1_star">★ 1 Star</option>
						<option value="2_stars">★★ 2 Stars</option>
						<option value="3_stars">★★★ 3 Stars</option>
						<option value="bib_gourmand">Bib Gourmand</option>
						<option value="green_star">Green Star</option>
					</select>
				</label>
				{/if}

				<label class="field-row">
					<span># Locations</span>
					<input type="number" name="num_locations" min="1" bind:value={selectedLead.num_locations} />
				</label>

				<label class="field-row field-row--inline">
					<span>Has app</span>
					<select name="has_app" bind:value={selectedLead.has_app}>
						<option value={null}>Unknown</option>
						<option value={true}>Yes</option>
						<option value={false}>No</option>
					</select>
				</label>

				{#if selectedLead.product !== 'dialtone_med'}
					<label class="field-row">
						<span>POS system</span>
						<input type="text" name="uses_pos" bind:value={selectedLead.uses_pos} />
					</label>

					<label class="field-row field-row--inline">
						<span>Uses KDS</span>
						<select name="uses_kds" bind:value={selectedLead.uses_kds}>
							<option value={null}>Unknown</option>
							<option value={true}>Yes</option>
							<option value={false}>No</option>
						</select>
					</label>
				{/if}

				<label class="field-row field-row--inline">
					<span>Uses SMS</span>
					<select name="uses_sms" bind:value={selectedLead.uses_sms}>
						<option value={null}>Unknown</option>
						<option value={true}>Yes</option>
						<option value={false}>No</option>
					</select>
				</label>

				<div class="panel-actions">
					<button type="submit" class="btn-save" disabled={saving || !salesFormDirty}>
						{saving ? 'Saving…' : 'Save'}
					</button>
					<button type="button" class="btn-panel-close" onclick={closePanel}>Close</button>
					{#if saveMessage}
						<span class="save-message" class:save-message--error={saveMessage === 'Error saving'}>
							{saveMessage}
						</span>
					{/if}
				</div>
			</form>
		</section>
	</aside>
{/if}

<style>
	.crm-layout {
		max-width: 1440px;
		margin: 0 auto;
		padding: var(--space-2xl) var(--space-xl);
	}

	.crm-header {
		display: flex;
		align-items: baseline;
		gap: var(--space-md);
		margin-bottom: var(--space-lg);
	}

	.crm-toolbar {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		margin-bottom: var(--space-lg);
	}

	.crm-search {
		width: 320px;
		background: var(--bg-slate);
		border: 1px solid var(--border-edge);
		border-radius: 6px;
		color: var(--text-bright);
		padding: var(--space-sm) var(--space-md);
		font-size: 0.875rem;
		font-family: inherit;
	}

	.crm-search:focus {
		outline: none;
		border-color: var(--color-stream-blue);
	}

	.btn-reset-filters {
		min-height: 36px;
		padding: 0 var(--space-md);
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		background: var(--bg-slate);
		color: var(--text-bright);
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-reset-filters:hover:not(:disabled) {
		border-color: var(--color-stream-blue);
		color: var(--color-stream-blue);
	}

	.btn-reset-filters:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.crm-header h1 {
		font-size: 1.5rem;
	}

	.crm-count {
		font-size: 0.875rem;
		color: var(--text-muted);
	}

	.crm-table-wrap {
		overflow-x: auto;
	}

	.crm-pagination {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		padding: var(--space-md) 0;
		font-size: 0.8125rem;
		color: var(--text-muted);
	}

	.pagination-controls,
	.pagination-controls label {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}

	.pagination-controls button,
	.pagination-controls select {
		min-height: 32px;
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		background: var(--bg-slate);
		color: var(--text-bright);
		font: inherit;
	}

	.pagination-controls button {
		padding: 0 var(--space-md);
		cursor: pointer;
	}

	.pagination-controls button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.pagination-controls select {
		padding: 0 var(--space-sm);
		cursor: pointer;
	}

	.crm-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;
	}

	.crm-table th {
		text-align: left;
		padding: var(--space-sm) var(--space-md);
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
		border-bottom: 1px solid var(--border-edge);
	}

	.th-filter {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.th-filter select {
		background: var(--bg-slate);
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		color: var(--text-muted);
		font-size: 0.7rem;
		padding: 2px 4px;
		cursor: pointer;
		font-family: inherit;
	}

	.th-filter select:focus {
		outline: none;
		border-color: var(--color-stream-blue);
	}

	.th-sort {
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-weight: inherit;
		text-transform: inherit;
		letter-spacing: inherit;
		cursor: pointer;
	}

	.th-sort:hover,
	.th-sort:focus-visible {
		color: var(--color-stream-blue);
	}

	.th-sort:focus-visible {
		outline: 1px solid var(--color-stream-blue);
		outline-offset: 2px;
	}

	.crm-empty {
		text-align: center;
		color: var(--text-faded);
		padding: var(--space-2xl);
		font-size: 0.875rem;
	}

	.crm-table td {
		padding: var(--space-sm) var(--space-md);
		border-bottom: 1px solid var(--border-edge);
		color: var(--text-bright);
		vertical-align: middle;
	}

	/* Edit stays visible when the table is wider than the page and scrolls sideways. */
	.col-edit {
		position: sticky;
		right: 0;
		background: var(--bg-void);
	}

	.crm-row:hover td {
		background: var(--bg-slate);
	}

	.crm-row--selected td {
		background: color-mix(in srgb, var(--color-stream-blue) 8%, transparent);
	}

	.crm-name {
		font-weight: 500;
	}

	.badge {
		display: inline-block;
		padding: 2px 8px;
		border-radius: 4px;
		font-size: 0.75rem;
		font-weight: 600;
		background: var(--bg-slate);
		color: var(--text-muted);
	}

	.badge--new { background: color-mix(in srgb, var(--color-info) 15%, transparent); color: var(--color-info); }
	.badge--researched { background: color-mix(in srgb, #a78bfa 15%, transparent); color: #7c3aed; }
	.badge--reviewed { background: color-mix(in srgb, var(--color-data-teal) 15%, transparent); color: var(--color-data-teal); }
	.badge--prospect { background: color-mix(in srgb, var(--color-stream-blue) 15%, transparent); color: var(--color-stream-blue); }
	.badge--contacted { background: color-mix(in srgb, var(--color-byte-amber) 15%, transparent); color: var(--color-byte-amber); }
	.badge--followup { background: color-mix(in srgb, var(--color-byte-amber) 20%, transparent); color: var(--color-byte-amber); }
	.badge--demo { background: color-mix(in srgb, var(--color-data-teal) 15%, transparent); color: var(--color-data-teal); }
	.badge--won { background: color-mix(in srgb, var(--color-signal-green) 15%, transparent); color: var(--color-signal-green); }
	.badge--customer { background: color-mix(in srgb, var(--color-signal-green) 25%, transparent); color: var(--color-signal-green); }
	.badge--lost { background: color-mix(in srgb, var(--color-error) 15%, transparent); color: var(--color-error); }

	.btn-edit {
		padding: 4px 12px;
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		background: transparent;
		color: var(--text-muted);
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.btn-edit:hover {
		background: var(--bg-slate);
		color: var(--text-bright);
	}

	/* ── Edit Panel ───────────────────────────────────────── */
	.panel-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.4);
		z-index: 10;
	}

	.edit-panel {
		position: fixed;
		top: 0;
		right: 0;
		bottom: 0;
		width: 420px;
		background: var(--bg-carbon);
		border-left: 1px solid var(--border-edge);
		z-index: 11;
		overflow-y: auto;
		padding: var(--space-xl);
	}

	.panel-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		margin-bottom: var(--space-xl);
	}

	.panel-header h2 {
		font-size: 1.125rem;
		font-weight: 600;
		max-width: 100%;
	}

	.panel-title {
		display: flex;
		min-width: 0;
		max-width: 320px;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-sm);
	}

	.script-generated-badge {
		display: inline-flex;
		align-items: center;
		min-height: 22px;
		padding: 3px 8px;
		border: 1px solid color-mix(in srgb, var(--color-signal-green) 40%, transparent);
		border-radius: 4px;
		background: color-mix(in srgb, var(--color-signal-green) 12%, transparent);
		color: var(--color-signal-green);
		font-size: 0.68rem;
		font-weight: 600;
		line-height: 1.2;
	}

	.btn-close {
		background: none;
		border: none;
		color: var(--text-muted);
		font-size: 1.125rem;
		cursor: pointer;
		padding: 4px;
		line-height: 1;
	}

	.btn-close:hover { color: var(--text-bright); }

	.panel-section {
		margin-bottom: var(--space-xl);
	}

	.panel-section h3 {
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-muted);
		margin-bottom: var(--space-md);
		display: flex;
		align-items: center;
		gap: var(--space-sm);
	}

	.readonly-tag {
		font-size: 0.65rem;
		font-weight: 500;
		text-transform: none;
		letter-spacing: 0;
		padding: 2px 6px;
		border-radius: 4px;
		background: var(--bg-slate);
		color: var(--text-faded);
	}

	.field-list {
		display: grid;
		grid-template-columns: 120px 1fr;
		gap: var(--space-xs) var(--space-md);
		font-size: 0.8125rem;
	}

	.field-list dt { color: var(--text-muted); }
	.field-list dd { color: var(--text-bright); margin: 0; }

	.field-row {
		display: flex;
		flex-direction: column;
		gap: var(--space-xs);
		margin-bottom: var(--space-md);
		font-size: 0.8125rem;
	}

	.field-row span {
		color: var(--text-muted);
		font-size: 0.75rem;
		font-weight: 500;
	}

	.field-row input,
	.field-row select,
	.field-row textarea {
		background: var(--bg-slate);
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		color: var(--text-bright);
		padding: var(--space-sm);
		font-size: 0.875rem;
		font-family: inherit;
		width: 100%;
	}

	.field-row textarea { resize: vertical; }

	.form-note {
		margin: 0 0 var(--space-md);
		color: var(--text-muted);
		font-size: 0.8125rem;
		line-height: 1.45;
	}

	.field-row--inline {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
	}

	.field-row--inline select { width: auto; }

	.panel-actions {
		display: flex;
		align-items: center;
		gap: var(--space-md);
		margin-top: var(--space-lg);
	}

	.btn-save {
		padding: var(--space-sm) var(--space-lg);
		background: var(--color-stream-blue);
		color: #fff;
		border: none;
		border-radius: 6px;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-save:disabled { opacity: 0.6; cursor: not-allowed; }
	.btn-save:not(:disabled):hover { background: var(--color-deep-stream); }

	.btn-panel-close {
		padding: var(--space-sm) var(--space-lg);
		background: #e56b1f;
		color: #fff;
		border: none;
		border-radius: 6px;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-panel-close:hover { background: #bd4f12; }

	.save-message {
		font-size: 0.8125rem;
		color: var(--color-signal-green);
	}

	.save-message--error { color: var(--color-error); }

	.website-link {
		display: inline-block;
		margin-top: var(--space-xs);
		font-size: 0.8125rem;
		color: var(--color-stream-blue);
		text-decoration: none;
	}

	.website-link:hover {
		text-decoration: underline;
	}

	.phone-action {
		display: inline-flex;
		align-items: center;
		width: fit-content;
		min-height: 32px;
		padding: 0 var(--space-md);
		border: 1px solid var(--color-stream-blue);
		border-radius: 4px;
		color: var(--color-stream-blue);
		font-size: 0.8125rem;
		font-weight: 600;
		text-decoration: none;
	}

	.phone-action:hover {
		background: color-mix(in srgb, var(--color-stream-blue) 10%, transparent);
	}

	.contact-phone-field {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: var(--space-sm);
	}

	.contact-phone-field > label {
		min-width: 0;
	}

	.contact-phone-field .phone-action {
		min-height: 37px;
	}

	.btn-add-lead {
		margin-left: auto;
		padding: var(--space-sm) var(--space-lg);
		background: var(--color-stream-blue);
		color: #fff;
		border: none;
		border-radius: 6px;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-add-lead:hover {
		background: var(--color-deep-stream);
	}

	.required-note {
		font-size: 0.75rem;
		color: var(--text-muted);
		margin-bottom: var(--space-md);
	}

	.req {
		color: #ef4444;
		font-weight: 700;
		margin-right: 2px;
	}

	.field-row .req {
		color: #ef4444;
	}

	.add-error {
		color: var(--color-error);
		font-size: 0.8125rem;
		margin-bottom: var(--space-md);
	}

	.btn-cancel {
		padding: var(--space-sm) var(--space-lg);
		background: transparent;
		color: var(--text-muted);
		border: 1px solid var(--border-edge);
		border-radius: 6px;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-cancel:hover {
		color: var(--text-bright);
		background: var(--bg-slate);
	}

	.call-script-field textarea {
		min-height: 320px;
		resize: vertical;
		font-family: var(--font-code);
		font-size: 0.78rem;
		line-height: 1.5;
	}

	.call-script-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
	}

	.call-script-action {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-sm);
		min-width: 0;
	}

	.btn-generate {
		padding: 6px 10px;
		background: var(--color-data-teal);
		color: #fff;
		border: 0;
		border-radius: 4px;
		font: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-generate:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.script-message {
		font-size: 0.75rem;
		color: var(--color-signal-green);
		text-align: right;
		overflow-wrap: anywhere;
	}

	.script-error {
		color: var(--color-error);
	}

	.research-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-md);
		margin-bottom: var(--space-md);
	}

	.research-heading h3 { margin-bottom: 0; }

	.research-autosave {
		display: block;
		margin-top: 2px;
		color: var(--text-faded);
		font-size: 0.68rem;
	}

	.btn-research {
		padding: 6px 10px;
		border: 0;
		border-radius: 4px;
		background: var(--color-stream-blue);
		color: #fff;
		font: inherit;
		font-size: 0.75rem;
		font-weight: 600;
		cursor: pointer;
	}

	.btn-research:disabled { opacity: 0.45; cursor: not-allowed; }

	.research-message,
	.research-empty {
		margin: 0 0 var(--space-sm);
		color: var(--text-muted);
		font-size: 0.75rem;
	}

	.research-list {
		display: grid;
		gap: var(--space-sm);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.research-item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--space-sm);
		padding: var(--space-sm);
		border: 1px solid var(--border-edge);
		border-radius: 4px;
		background: var(--bg-slate);
	}

	.research-copy { display: grid; min-width: 0; gap: 3px; }
	.research-copy > a,
	.research-value { color: var(--text-bright); font-size: 0.75rem; overflow-wrap: anywhere; }
	.research-category { color: var(--text-muted); font-size: 0.68rem; font-weight: 600; text-transform: uppercase; }
	.research-source { color: var(--text-faded); font-size: 0.68rem; }
	.research-source a { color: var(--color-stream-blue); }
	.research-review { display: flex; align-items: flex-start; gap: 4px; }
	.research-review button { width: 26px; height: 26px; border: 1px solid var(--border-edge); border-radius: 4px; background: transparent; color: var(--text-muted); cursor: pointer; }
	.research-review button:hover { color: var(--text-bright); background: var(--bg-carbon); }
	.review-status { padding: 4px 6px; border-radius: 4px; color: var(--text-muted); font-size: 0.65rem; text-transform: capitalize; }
	.review-status--approved { color: var(--color-signal-green); }
	.review-status--rejected { color: var(--color-error); }

	/* ── Phones ───────────────────────────────────────────── */
	@media (max-width: 767px) {
		.crm-layout {
			padding: var(--space-lg) var(--space-md) var(--space-2xl);
		}

		.crm-header {
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-xs) var(--space-md);
		}

		.crm-header h1 {
			flex: 1 1 auto;
		}

		.crm-count {
			order: 3;
			flex-basis: 100%;
		}

		.btn-add-lead {
			min-height: 44px;
		}

		.crm-search {
			flex: 1;
			width: auto;
			min-width: 0;
			min-height: 44px;
			font-size: 1rem;
		}

		.btn-reset-filters {
			min-height: 44px;
		}

		/* The table becomes a list of cards, and its header row a block of filters. */
		.crm-table-wrap {
			overflow-x: visible;
		}

		.crm-table,
		.crm-table thead,
		.crm-table tbody,
		.crm-table tr,
		.crm-table th,
		.crm-table td {
			display: block;
		}

		.crm-table thead tr {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: var(--space-md);
			padding-bottom: var(--space-md);
			border-bottom: 1px solid var(--border-edge);
		}

		.crm-table th {
			padding: 0;
			border-bottom: 0;
		}

		.crm-table th.th-plain,
		.crm-table th.col-edit {
			display: none;
		}

		.th-filter select {
			width: 100%;
			min-height: 40px;
			font-size: 0.9375rem;
		}

		.th-sort {
			padding-left: 0;
			text-align: left;
		}

		.crm-table tbody tr {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 2px var(--space-sm);
			padding: var(--space-md) 0;
			border-bottom: 1px solid var(--border-edge);
		}

		.crm-table td {
			padding: 0;
			border-bottom: 0;
		}

		.crm-row:hover td,
		.crm-row--selected td {
			background: transparent;
		}

		.crm-row--selected {
			background: color-mix(in srgb, var(--color-stream-blue) 8%, transparent);
		}

		.crm-name {
			flex: 1 1 100%;
			font-size: 1rem;
			font-weight: 600;
		}

		.crm-table td.crm-meta {
			color: var(--text-muted);
			font-size: 0.8125rem;
		}

		.crm-meta + .crm-meta::before {
			content: '·';
			margin-right: var(--space-sm);
		}

		.crm-phone {
			flex: 1 1 100%;
		}

		.crm-phone .phone-link {
			display: inline-flex;
			align-items: center;
			min-height: 44px;
			font-size: 1.0625rem;
			font-weight: 600;
		}

		.crm-table td.crm-flag {
			color: var(--text-muted);
			font-size: 0.8125rem;
		}

		.crm-flag::before {
			content: attr(data-label) ' ';
		}

		.crm-table td.col-edit {
			position: static;
			margin-left: auto;
			background: transparent;
		}

		.btn-edit {
			min-height: 40px;
			padding: 8px 20px;
			font-size: 0.875rem;
		}

		.crm-pagination {
			flex-direction: column;
			align-items: stretch;
		}

		.pagination-controls {
			justify-content: space-between;
		}

		.pagination-controls button,
		.pagination-controls select {
			min-height: 44px;
		}

		/* The side panel fills the screen. */
		.edit-panel {
			left: 0;
			width: auto;
			padding: var(--space-lg) var(--space-md) var(--space-2xl);
			border-left: 0;
		}

		.panel-title {
			max-width: none;
		}

		.btn-close {
			min-width: 44px;
			min-height: 44px;
		}

		.field-list {
			grid-template-columns: 96px 1fr;
		}

		.field-row input,
		.field-row select,
		.field-row textarea {
			min-height: 44px;
			font-size: 1rem;
		}

		/* Save stays in reach however long the form is. */
		.panel-actions {
			position: sticky;
			bottom: calc(-1 * var(--space-2xl));
			flex-wrap: wrap;
			margin: var(--space-lg) calc(-1 * var(--space-md)) calc(-1 * var(--space-2xl));
			padding: var(--space-md) var(--space-md) var(--space-lg);
			border-top: 1px solid var(--border-edge);
			background: var(--bg-carbon);
		}

		.btn-save,
		.btn-panel-close,
		.btn-cancel {
			flex: 1;
			min-height: 44px;
		}

		.research-review button {
			width: 40px;
			height: 40px;
		}
	}
</style>
