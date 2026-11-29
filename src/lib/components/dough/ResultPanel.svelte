<script lang="ts">
	import { yeastInfo } from '$lib/data/reference';
	import { formatWeight } from '$lib/utils/baker-percentage';
	import { yeastEquivalents } from '$lib/utils/yeast';
	import { formatClock, formatHours, warningLabels } from '$lib/utils/format-plan';
	import { strengthLevelLabels } from '$lib/utils/dough-strength';
	import type { DoughPlanWarning } from '$lib/utils/dough-planner';
	import type { SourdoughPlanWarning } from '$lib/utils/sourdough';
	import ProofingTimeline from './ProofingTimeline.svelte';
	import PlanSteps from './PlanSteps.svelte';
	import type { DoughWorkbench } from '$lib/stores/dough-workbench.svelte';

	let { workbench }: { workbench: DoughWorkbench } = $props();

	let plan = $derived(workbench.yeastPlan);
	let sourdough = $derived(workbench.sourdoughPlan);
	let yeastName = $derived(
		yeastInfo.find((info) => info.type === workbench.yeastType)?.nameDa ?? workbench.yeastType
	);
	let stages = $derived(
		plan?.stages ??
			(sourdough
				? [
						{
							id: 'main' as const,
							nameDa: 'Dejen',
							ingredients: sourdough.ingredients,
							totalWeight: sourdough.totalWeight
						}
					]
				: [])
	);
	let warnings = $derived<(DoughPlanWarning | SourdoughPlanWarning)[]>(
		plan?.warnings ?? sourdough?.warnings ?? []
	);
	let perBall = $derived(
		workbench.sizingMode === 'balls' && workbench.ballCount > 0
			? workbench.totalDoughWeight / workbench.ballCount
			: 0
	);
	let strength = $derived(workbench.strength);
	let cooling = $derived(workbench.cooling);

	let yeastAlternatives = $derived(
		plan ? yeastEquivalents(plan.yeastWeight, workbench.yeastType) : []
	);

	/** Yeast sits at fractions of a percent, so one decimal would round it to nothing. */
	function formatPercentage(percentage: number): string {
		return percentage > 0 && percentage < 1 ? percentage.toFixed(3) : percentage.toFixed(1);
	}
</script>

<div class="panel">
	<h2 class="panel-title">Resultat</h2>

	{#if plan}
		<div class="highlight">
			<p class="muted">{yeastName} til {formatHours(workbench.totalProofHours)} hævning</p>
			<p class="value">
				{plan.yeastWeight}
				<span class="value-unit">g</span>
				<span class="badge badge-primary">{plan.yeastPercentage.toFixed(3)} %</span>
			</p>
			{#if yeastAlternatives.length > 0}
				<p class="muted">
					Svarer til {yeastAlternatives
						.map((alt) => `${formatWeight(alt.weight)} ${alt.nameDa.toLowerCase()}`)
						.join(' · ')}
				</p>
			{/if}
			{#if plan.predough}
				<p class="muted split-note">
					Heraf {plan.predoughYeastWeight} g i {plan.predough.nameDa.toLowerCase()} og
					{plan.mainYeastWeight} g i hoveddejen
				</p>
			{/if}
		</div>
	{:else if sourdough}
		<div class="highlight">
			<p class="muted">Surdej ({workbench.starterHydrationPercentage} % hydration)</p>
			<p class="value">
				{sourdough.starterWeight}
				<span class="value-unit">g</span>
				<span class="badge badge-primary">{workbench.starterPercentage} %</span>
			</p>
			<p class="muted">
				Indeholder {sourdough.flourInStarter} g mel og {sourdough.waterInStarter} g vand
			</p>
		</div>
	{:else if workbench.resolvedFlourWeight <= 0}
		<p class="empty">Angiv hvor meget dej du skal have.</p>
	{:else}
		<p class="empty">{warningLabels['no-proof-time']}</p>
	{/if}

	{#if plan || sourdough}
		<div class="stats">
			<div class="stat">
				<span class="label">Hydration</span>
				{#if workbench.overallHydration !== null}
					<strong>{workbench.overallHydration.toFixed(1)} %</strong>
					<small>{workbench.hydrationPercentage} % af tilsat mel</small>
				{:else}
					<strong>{workbench.hydrationPercentage.toFixed(1)} %</strong>
				{/if}
			</div>
			<div class="stat">
				<span class="label">Samlet dej</span>
				<strong>{formatWeight(workbench.totalDoughWeight)}</strong>
			</div>
			<div class="stat">
				<span class="label">Mel</span>
				<strong>{formatWeight(Math.round(workbench.resolvedFlourWeight))}</strong>
			</div>
			{#if perBall > 0}
				<div class="stat">
					<span class="label">Pr. kugle</span>
					<strong>{formatWeight(Math.round(perBall))}</strong>
				</div>
			{:else if workbench.hydrationDelta !== null}
				<div class="stat">
					<span class="label">Mod mål {workbench.targetHydrationPercentage} %</span>
					<strong>
						{workbench.hydrationDelta === 0
							? 'på målet'
							: `${workbench.hydrationDelta > 0 ? '+' : ''}${workbench.hydrationDelta} g vand`}
					</strong>
				</div>
			{/if}
		</div>

		{#each stages as stage (stage.id)}
			<div class="table-wrap">
				{#if stages.length > 1}
					<h3 class="stage-name">{stage.nameDa}</h3>
				{/if}
				<table>
					<thead>
						<tr>
							<th scope="col">Ingrediens</th>
							<th scope="col" class="num">%</th>
							<th scope="col" class="num">Gram</th>
						</tr>
					</thead>
					<tbody>
						{#each stage.ingredients as ingredient (ingredient.id)}
							<tr>
								<td>{ingredient.nameDa}</td>
								<td class="num">{formatPercentage(ingredient.percentage)}</td>
								<td class="num">{ingredient.weight}</td>
							</tr>
						{/each}
						<tr class="total">
							<td>{stages.length > 1 ? 'Delvægt' : 'Total'}</td>
							<td class="num"></td>
							<td class="num">{stage.totalWeight}</td>
						</tr>
					</tbody>
				</table>
			</div>
		{/each}

		{#if stages.length > 1}
			<p class="grand-total">
				Samlet dejvægt <strong>{formatWeight(workbench.totalDoughWeight)}</strong>
			</p>
		{/if}

		{#if workbench.split.fridgeHours > 0}
			<div class="cooling">
				<h3>På vej i køleskabet</h3>
				<div class="stats">
					<div class="stat">
						<span class="label">Temperatur når den sættes ind</span>
						<strong>{cooling.temperatureAtFridgeEntry.toFixed(1)} °C</strong>
					</div>
					<div class="stat">
						<span class="label">Tid før den er kold</span>
						{#if cooling.hoursToCold >= workbench.split.fridgeHours}
							<strong class="tight">Bliver ikke kold</strong>
						{:else}
							<strong>{formatHours(cooling.hoursToCold)}</strong>
						{/if}
					</div>
					{#if workbench.fridgeDeadline}
						<div class="stat">
							<span class="label">Skal på køl senest</span>
							<strong>{formatClock(workbench.fridgeDeadline)}</strong>
						</div>
					{/if}
					{#if workbench.warmSlackHours !== null}
						<div class="stat">
							<span class="label">Spillerum på bordet</span>
							<strong
								class:tight={workbench.warmSlackHours < 0.5}
								class:over={workbench.warmSlackHours < 0}
							>
								{workbench.warmSlackHours < 0 ? '−' : '+'}{formatHours(
									Math.abs(workbench.warmSlackHours)
								)}
							</strong>
						</div>
					{/if}
				</div>

				{#if cooling.hoursToCold >= workbench.split.fridgeHours && workbench.split.fridgeHours > 0}
					<p class="warning">
						Dejen er stadig ikke kold, når køletiden er slut — den hæver hele vejen. Del den i
						kugler, eller brug en lav, bred beholder.
					</p>
				{/if}

				{#if cooling.extraWarmEquivalentHours >= 0.75}
					<p class="warning">
						Dejen hæver videre, mens den køler ned — det svarer til
						{formatHours(cooling.extraWarmEquivalentHours)} ekstra hævning ved stuetemperatur, og det
						er regnet ind i gærmængden. Del dejen i kugler eller brug en lav beholder, så den køler hurtigere.
					</p>
				{/if}

				{#if workbench.warmSlackHours !== null && workbench.warmSlackHours < 0}
					<p class="warning">
						Med denne gærmængde er dejen færdighævet, før stuehævningen er slut. Kort stuehævningen
						ned, eller sæt dejen på køl tidligere.
					</p>
				{/if}
			</div>
		{/if}

		<div class="plan-block">
			<h3>Tidsplan</h3>
			<ProofingTimeline steps={workbench.steps} />
			<PlanSteps steps={workbench.steps} />
		</div>

		{#if sourdough}
			<p class="muted">
				Estimeret bulkhævning {sourdough.schedule.bulkFermentation.min}-{sourdough.schedule
					.bulkFermentation.max} timer, endelig hævning {sourdough.schedule.finalProofRoom
					.min}-{sourdough.schedule.finalProofRoom.max} timer ved stuetemperatur eller {sourdough
					.schedule.finalProofFridge.min}-{sourdough.schedule.finalProofFridge.max} timer på køl.
			</p>
		{/if}

		{#each warnings as warning (warning)}
			<p class="warning">{warningLabels[warning]}</p>
		{/each}

		{#if strength.findings.length > 0}
			<div class="strength">
				<h3>Dejens styrke</h3>
				{#each strength.findings as finding (finding.id)}
					<div class="finding {finding.level}">
						<p class="finding-head">
							<span class="finding-level">{strengthLevelLabels[finding.level]}</span>
							{finding.titleDa}
						</p>
						<p class="finding-body">{finding.bodyDa}</p>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-md);
	}

	.panel-title {
		font-size: var(--font-size-lg);
		margin: 0;
	}

	.muted {
		margin: 0;
		color: var(--color-text-secondary);
		font-size: var(--font-size-sm);
	}

	.highlight {
		background: rgba(var(--color-primary-rgb), 0.06);
		border: 1px solid var(--color-primary-light);
		border-radius: var(--radius-md);
		padding: var(--spacing-md);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.value {
		margin: 0;
		font-size: var(--font-size-2xl);
		font-weight: 700;
		display: flex;
		align-items: baseline;
		gap: var(--spacing-xs);
		font-variant-numeric: tabular-nums;
	}

	.value-unit {
		font-size: var(--font-size-md);
		font-weight: 500;
	}

	.split-note {
		margin-top: var(--spacing-xs);
	}

	.empty {
		margin: 0;
		color: var(--color-text-secondary);
		font-size: var(--font-size-sm);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--spacing-xs);
	}

	.stat {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--spacing-xs) var(--spacing-sm);
		background: var(--color-background);
		display: flex;
		flex-direction: column;
	}

	.stat strong {
		font-variant-numeric: tabular-nums;
	}

	.stat small {
		color: var(--color-text-secondary);
		font-size: var(--font-size-xs);
	}

	.table-wrap {
		overflow-x: auto;
	}

	.stage-name {
		font-size: var(--font-size-sm);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-secondary);
		margin: 0 0 var(--spacing-xs);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--font-size-sm);
	}

	th {
		text-align: left;
		font-size: var(--font-size-xs);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--color-text-secondary);
		padding: var(--spacing-xs);
		border-bottom: 1px solid var(--color-border);
	}

	td {
		padding: var(--spacing-xs);
		border-bottom: 1px solid var(--color-border);
	}

	tr.total td {
		font-weight: 700;
		background: var(--color-background);
		border-bottom: none;
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.grand-total {
		margin: 0;
		font-size: var(--font-size-sm);
		display: flex;
		justify-content: space-between;
	}

	.plan-block {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-sm);
	}

	.plan-block h3 {
		font-size: var(--font-size-md);
		margin: 0;
	}

	.cooling {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-xs);
	}

	.cooling h3 {
		font-size: var(--font-size-md);
		margin: 0;
	}

	.stat strong.tight {
		color: var(--color-warning);
	}

	.stat strong.over {
		color: var(--color-error);
	}

	.strength {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-xs);
	}

	.strength h3 {
		font-size: var(--font-size-md);
		margin: 0 0 2px;
	}

	.finding {
		border: 1px solid var(--color-border);
		border-left: 3px solid var(--color-border);
		border-radius: var(--radius-md);
		padding: var(--spacing-sm);
		background: var(--color-background);
	}

	.finding.info {
		border-left-color: var(--color-text-secondary);
	}

	.finding.caution {
		border-left-color: var(--color-warning);
		background: var(--color-warning-bg);
	}

	.finding.warning {
		border-left-color: var(--color-error);
		background: rgba(var(--color-primary-rgb), 0.06);
	}

	.finding-head {
		margin: 0;
		font-weight: 600;
		font-size: var(--font-size-sm);
	}

	.finding-level {
		display: inline-block;
		font-size: var(--font-size-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--color-text-secondary);
		margin-right: var(--spacing-xs);
	}

	.finding-body {
		margin: 2px 0 0;
		font-size: var(--font-size-sm);
		color: var(--color-text-secondary);
	}

	.warning {
		margin: 0;
		padding: var(--spacing-sm);
		border-radius: var(--radius-md);
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		font-size: var(--font-size-sm);
	}
</style>
