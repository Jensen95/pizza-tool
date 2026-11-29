// ABOUTME: Reactive state for the dough workbench — sizing, recipe, proofing plan and results
import type { YeastInfo } from '$lib/models';
import {
	nonFlourPercentageSum,
	planDough,
	resolveFlourWeight,
	type DoughIngredientRow,
	type DoughPlannerState,
	type DoughSizing,
	type LeaveningType,
	type SizingMode
} from '$lib/utils/dough-planner';
import { convertYeastPercentage } from '$lib/utils/yeast';
import {
	planSourdough,
	sourdoughFlourFromDoughWeight,
	sourdoughOverallHydration,
	waterForOverallHydration
} from '$lib/utils/sourdough';
import {
	createPredoughConfig,
	fitPredoughWindow,
	predoughDefaults,
	type PredoughConfig,
	type PredoughKind
} from '$lib/utils/predough';
import {
	buildPhases,
	findProofingStyle,
	fitStyle,
	hoursUntil,
	scheduleBackwards,
	scheduleForwards,
	splitTotalHours,
	type ProofingSplit,
	type ProofingStyleId
} from '$lib/utils/proofing-styles';
import {
	REFERENCE_ROOM_TEMPERATURE,
	analyseFridgeCooling,
	maxWarmHours,
	predictYeast as predictYeastRaw
} from '$lib/utils/fermentation';
import { createRow } from '$lib/utils/dough-ingredients';
import { analyseDoughStrength } from '$lib/utils/dough-strength';
import { get } from 'svelte/store';
import { preferences } from '$lib/stores/preferences';

export type TimeMode = 'duration' | 'deadline';

/** Format a Date for a `datetime-local` input, which works in local time. */
export function toDatetimeLocal(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
		date.getHours()
	)}:${pad(date.getMinutes())}`;
}

export function fromDatetimeLocal(value: string): Date | null {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** The next local occurrence of an "HH:MM" clock time strictly after `now`, or null if invalid. */
export function readyAtFromClock(hhmm: string, now: Date): Date | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (hours > 23 || minutes > 59) return null;
	const date = new Date(now);
	date.setHours(hours, minutes, 0, 0);
	if (date.getTime() <= now.getTime()) date.setDate(date.getDate() + 1);
	return date;
}

/**
 * The first occurrence of an "HH:MM" clock time strictly after `now` that leaves at least
 * `minLeadHours` before it, or null if the clock time is invalid.
 */
export function sameDayReadyAt(hhmm: string, now: Date, minLeadHours: number): Date | null {
	const date = readyAtFromClock(hhmm, now);
	if (!date) return null;
	const lead = Math.max(0, minLeadHours);
	while ((date.getTime() - now.getTime()) / 3_600_000 < lead) date.setDate(date.getDate() + 1);
	return date;
}

/** The next time dinner is plausible: 18:00 today, or tomorrow if that has passed. */
export function defaultReadyAt(now = new Date()): Date {
	const target = new Date(now);
	target.setMinutes(0, 0, 0);
	target.setHours(18);
	if (target.getTime() - now.getTime() < 3 * 3_600_000) {
		target.setDate(target.getDate() + 1);
	}
	return target;
}

export class DoughWorkbench {
	name = $state('');

	// How much dough
	sizingMode = $state<SizingMode>('balls');
	flourWeight = $state(1000);
	doughWeight = $state(1700);
	ballCount = $state(6);
	ballWeight = $state(260);

	// What is in it
	leavening = $state<LeaveningType>('yeast');
	hydrationPercentage = $state(65);
	saltPercentage = $state(2.5);
	targetHydrationPercentage = $state(65);
	yeastType = $state<YeastInfo['type']>(get(preferences).defaultYeastType);
	flours = $state<DoughIngredientRow[]>([]);
	extras = $state<DoughIngredientRow[]>([]);
	starterPercentage = $state(20);
	starterHydrationPercentage = $state(100);

	// Predough
	predoughEnabled = $state(false);
	predough = $state<PredoughConfig>(createPredoughConfig('poolish'));

	// When
	timeMode = $state<TimeMode>('duration');
	styleId = $state<ProofingStyleId>('cold-overnight');
	roomHours = $state(3);
	fridgeHours = $state(24);
	temperHours = $state(2);
	roomTemperature = $state(REFERENCE_ROOM_TEMPERATURE);
	/** Measured with a probe right after kneading */
	doughTemperature = $state(24);
	autolyseEnabled = $state(false);
	autolyseHours = $state(0.75);
	readyAtValue = $state(toDatetimeLocal(defaultReadyAt()));
	nowMs = $state(Date.now());

	// Legacy fields kept so plans saved by the old planner still load
	oilPercentage = $state(0);
	sugarPercentage = $state(0);

	now = $derived(new Date(this.nowMs));
	readyAt = $derived(fromDatetimeLocal(this.readyAtValue));

	/** "HH:MM" of the ready time, for a plain time input; empty when there is none. */
	readyClockValue = $derived(this.readyAt ? this.readyAtValue.slice(11, 16) : '');

	availableHours = $derived(this.readyAt ? hoursUntil(this.readyAt, this.now) : 0);

	autolyseWindow = $derived(this.autolyseEnabled ? Math.max(0, this.autolyseHours) : 0);

	/** Share of the water held back for the end of kneading, 0 to 1. */
	holdBackShare = $derived(
		this.hydrationPercentage > 0
			? this.extras
					.filter((row) => row.type === 'water')
					.reduce((sum, row) => sum + Math.max(0, row.percentage), 0) / this.hydrationPercentage
			: 0
	);

	/** True only when a predough is both switched on and meaningful for this dough. */
	usesPredough = $derived(this.predoughEnabled && this.leavening === 'yeast');

	/** The predough window the baker set themselves. */
	ownPredoughHours = $derived(
		Math.max(0, this.predough.roomHours) + Math.max(0, this.predough.fridgeHours)
	);

	styleFit = $derived(
		this.timeMode === 'deadline' && this.styleId !== 'custom'
			? fitStyle(this.styleId, this.availableHours, {
					autolyseHours: this.autolyseWindow,
					predoughHours: this.usesPredough ? this.ownPredoughHours : 0
				})
			: null
	);

	/**
	 * The proofing split in play, either fitted to the deadline or typed in
	 * directly. A style that reserves a predough window only gets one when there
	 * is actually a predough to put in it.
	 */
	split = $derived<ProofingSplit>(
		(this.styleFit
			? {
					...this.styleFit.split,
					predoughHours: this.usesPredough ? this.styleFit.split.predoughHours : 0
				}
			: null) ?? {
			predoughHours: this.usesPredough ? this.ownPredoughHours : 0,
			autolyseHours: this.autolyseWindow,
			roomHours: Math.max(0, this.roomHours),
			fridgeHours: Math.max(0, this.fridgeHours),
			temperHours: Math.max(0, this.temperHours)
		}
	);

	/**
	 * The predough window. In deadline mode the fitted split decides how long it
	 * gets; a biga sits out, a poolish gets a short start before the fridge.
	 */
	predoughConfig = $derived<PredoughConfig | null>(
		this.usesPredough
			? {
					...this.predough,
					// Only a style that actually reserves a predough window overrides the
					// hours; otherwise the user's own predough timing stands.
					...(this.styleFit && this.styleFit.split.predoughHours > 0
						? fitPredoughWindow(this.predough.kind, this.styleFit.split.predoughHours)
						: {}),
					roomTemperature: this.roomTemperature
				}
			: null
	);

	/**
	 * Thermal mass of the whole dough. Estimated from the percentages rather than
	 * read off the finished plan: the plan's yeast depends on the temperature
	 * model, which depends on this, so taking the plan's total would be circular.
	 */
	estimatedDoughWeight = $derived.by(() => {
		if (this.sizingMode === 'balls') {
			return Math.max(0, this.ballCount) * Math.max(0, this.ballWeight);
		}
		if (this.sizingMode === 'dough') return Math.max(0, this.doughWeight);
		return (
			Math.max(0, this.flourWeight) *
			(1 +
				(this.hydrationPercentage +
					this.saltPercentage +
					this.oilPercentage +
					this.sugarPercentage) /
					100)
		);
	});

	/** Weight of one piece once shaped — a ball cools far faster than a bulk. */
	pieceWeight = $derived(
		this.sizingMode === 'balls' && this.ballWeight > 0 ? this.ballWeight : this.estimatedDoughWeight
	);

	thermalSchedule = $derived({
		roomHours: this.split.roomHours,
		fridgeHours: this.split.fridgeHours,
		temperHours: this.split.temperHours,
		roomTemperature: this.roomTemperature,
		doughTemperature: this.doughTemperature,
		bulkWeight: this.estimatedDoughWeight,
		pieceWeight: this.pieceWeight
	});

	cooling = $derived(analyseFridgeCooling(this.thermalSchedule));

	/** Yeast estimate used to work backwards from a target dough weight. */
	yeastPercentageEstimate = $derived.by(() => {
		const prediction = predictYeastRaw(this.thermalSchedule);
		if (!prediction) return 0;
		return convertYeastPercentage(prediction.idyPercentage, 'instant', this.yeastType);
	});

	/**
	 * How long the dough can stay out before the yeast has used its budget — in
	 * other words, the point where it has to go into the fridge.
	 */
	warmBudgetHours = $derived.by(() => {
		// The budget is a yeast budget. A sourdough has none to spend, so a
		// deadline worked out from one would be invented.
		if (this.leavening !== 'yeast' || this.split.fridgeHours <= 0) return null;
		const prediction = predictYeastRaw(this.thermalSchedule);
		if (!prediction) return null;
		return maxWarmHours(this.thermalSchedule, prediction.idyPercentage);
	});

	/** Spare time between the planned bulk and the point of no return. */
	warmSlackHours = $derived(
		this.warmBudgetHours === null ? null : this.warmBudgetHours - this.split.roomHours
	);

	/** When the dough has to be in the fridge, on the clock. */
	fridgeDeadline = $derived.by(() => {
		if (this.warmBudgetHours === null) return null;
		const mixStep = this.steps.find((step) => step.id === 'mix');
		if (!mixStep) return null;
		return new Date(mixStep.startsAt.getTime() + this.warmBudgetHours * 3_600_000);
	});

	sizing = $derived<DoughSizing>({
		mode: this.sizingMode,
		flourWeight: this.flourWeight,
		doughWeight: this.doughWeight,
		ballCount: this.ballCount,
		ballWeight: this.ballWeight
	});

	sourdoughPartial = $derived({
		hydrationPercentage: this.hydrationPercentage,
		saltPercentage: this.saltPercentage,
		oilPercentage: this.oilPercentage,
		sugarPercentage: this.sugarPercentage,
		starterPercentage: this.starterPercentage,
		starterHydrationPercentage: this.starterHydrationPercentage,
		flours: this.flours,
		extras: this.extras
	});

	resolvedFlourWeight = $derived.by(() => {
		if (this.sizingMode === 'flour') return Math.max(0, this.flourWeight);

		const targetWeight =
			this.sizingMode === 'balls'
				? Math.max(0, this.ballCount) * Math.max(0, this.ballWeight)
				: Math.max(0, this.doughWeight);

		if (this.leavening === 'sourdough') {
			return sourdoughFlourFromDoughWeight(targetWeight, this.sourdoughPartial);
		}

		return resolveFlourWeight(
			this.sizing,
			nonFlourPercentageSum(
				{
					hydrationPercentage: this.hydrationPercentage,
					saltPercentage: this.saltPercentage,
					oilPercentage: this.oilPercentage,
					sugarPercentage: this.sugarPercentage,
					extras: this.extras
				},
				this.yeastPercentageEstimate
			)
		);
	});

	plannerState = $derived<DoughPlannerState>({
		flourWeight: this.resolvedFlourWeight,
		hydrationPercentage: this.hydrationPercentage,
		saltPercentage: this.saltPercentage,
		oilPercentage: this.oilPercentage,
		sugarPercentage: this.sugarPercentage,
		yeastType: this.yeastType,
		roomHours: this.split.roomHours,
		fridgeHours: this.split.fridgeHours,
		temperHours: this.split.temperHours,
		roomTemperature: this.roomTemperature,
		doughTemperature: this.doughTemperature,
		bulkWeight: this.estimatedDoughWeight,
		pieceWeight: this.pieceWeight,
		flours: this.flours,
		extras: this.extras,
		predough: this.predoughConfig,
		leavening: this.leavening,
		starterPercentage: this.starterPercentage,
		starterHydrationPercentage: this.starterHydrationPercentage,
		sizing: this.sizing,
		styleId: this.styleId,
		autolyseHours: this.autolyseWindow
	});

	yeastPlan = $derived(this.leavening === 'yeast' ? planDough(this.plannerState) : null);

	sourdoughPlan = $derived(
		this.leavening === 'sourdough'
			? planSourdough({ flourWeight: this.resolvedFlourWeight, ...this.sourdoughPartial })
			: null
	);

	hasPlan = $derived(Boolean(this.yeastPlan ?? this.sourdoughPlan));

	strength = $derived(
		analyseDoughStrength(this.flours, this.extras, {
			flourWeight: this.resolvedFlourWeight,
			hydrationPercentage: this.hydrationPercentage,
			oilPercentage: this.oilPercentage,
			sugarPercentage: this.sugarPercentage
		})
	);

	totalDoughWeight = $derived(this.yeastPlan?.totalWeight ?? this.sourdoughPlan?.totalWeight ?? 0);

	/** Overall hydration with the starter's flour counted in; sourdough only. */
	overallHydration = $derived(
		this.leavening === 'sourdough'
			? Math.round(sourdoughOverallHydration(this.sourdoughPartial) * 10) / 10
			: null
	);

	/** Water needed to reach the target overall hydration; sourdough only. */
	hydrationDelta = $derived.by(() => {
		if (this.leavening !== 'sourdough') return null;
		// A target seeded from the displayed (rounded) figure is on target by definition.
		if (this.overallHydration !== null && this.targetHydrationPercentage === this.overallHydration)
			return 0;
		const water = Math.round(
			waterForOverallHydration(
				this.resolvedFlourWeight,
				this.sourdoughPartial,
				this.targetHydrationPercentage
			)
		);
		return Math.abs(water) < 1 ? 0 : water;
	});

	/** Switch leavening; going to sourdough seeds the target from the current hydration. */
	setLeavening(kind: LeaveningType) {
		this.leavening = kind;
		if (kind === 'sourdough' && this.overallHydration !== null) {
			this.targetHydrationPercentage = this.overallHydration;
		}
	}

	phases = $derived(
		buildPhases(this.split, {
			predoughNameDa: this.predoughEnabled ? predoughDefaults[this.predough.kind].nameDa : 'Fordej',
			leavening: this.leavening,
			holdBackShare: this.holdBackShare
		})
	);

	steps = $derived(
		this.timeMode === 'deadline' && this.readyAt
			? scheduleBackwards(this.phases, this.readyAt)
			: scheduleForwards(this.phases, this.now)
	);

	/** Fermentation only — the autolyse carries no yeast, so it is not proofing time. */
	totalProofHours = $derived(splitTotalHours(this.split) - this.split.autolyseHours);

	/** Everything the plan occupies on the clock, autolyse included. */
	totalWindowHours = $derived(splitTotalHours(this.split));

	style = $derived(findProofingStyle(this.styleId));

	/** Pick only a clock time: the date becomes its next occurrence. Invalid input changes nothing. */
	setReadyClock(hhmm: string) {
		const next = this.nextReadyAt(hhmm);
		if (next) this.readyAtValue = toDatetimeLocal(next);
	}

	/** Same-day needs its minimum proof plus autolyse ahead; other styles take the next occurrence. */
	private nextReadyAt(hhmm: string): Date | null {
		const sameDay = this.styleId === 'same-day' ? findProofingStyle('same-day') : undefined;
		return sameDay
			? sameDayReadyAt(hhmm, this.now, sameDay.minHours + this.autolyseWindow)
			: readyAtFromClock(hhmm, this.now);
	}

	setTimeMode(mode: TimeMode) {
		this.timeMode = mode;
		if (mode === 'deadline' && this.styleId === 'same-day')
			this.setReadyClock(this.readyClockValue);
	}

	/** Autolyse rest in whole minutes; the plan itself keeps storing hours. */
	get autolyseMinutes(): number {
		return Math.round(this.autolyseHours * 60);
	}

	set autolyseMinutes(minutes: number) {
		// A cleared number input binds null/NaN: keep the rest rather than zeroing it
		if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return;
		this.autolyseHours = minutes / 60;
	}

	/** Apply a style's split to the editable hour fields. */
	applyStyle(id: ProofingStyleId) {
		this.styleId = id;
		const style = findProofingStyle(id);
		if (!style) return;

		// The date is implied for a same-day plan: keep the clock time, move to its next occurrence
		if (id === 'same-day' && this.timeMode === 'deadline') {
			this.setReadyClock(this.readyClockValue);
		}

		const window =
			this.timeMode === 'deadline' && this.availableHours > 0
				? this.availableHours
				: Math.min(style.maxHours, Math.max(style.minHours, this.totalProofHours));
		const fit = fitStyle(id, window, { autolyseHours: this.autolyseWindow });
		if (!fit) return;

		this.roomHours = fit.split.roomHours;
		this.fridgeHours = fit.split.fridgeHours;
		this.temperHours = fit.split.temperHours;

		if (style.usesPredough) {
			this.predoughEnabled = true;
			const predoughWindow = fitPredoughWindow(this.predough.kind, fit.split.predoughHours);
			this.predough = { ...this.predough, ...predoughWindow };
		}
	}

	/** Any manual change to the hours means the plan no longer follows a style. */
	markCustomSplit() {
		this.styleId = 'custom';
	}

	/** Changing yeast type sticks, since it is a pantry fact rather than a per-plan choice. */
	setYeastType(type: YeastInfo['type']) {
		this.yeastType = type;
		preferences.setDefaultYeastType(type);
	}

	setPredoughKind(kind: PredoughKind) {
		this.predough = createPredoughConfig(kind);
	}

	addFlour() {
		const first = this.flours.length === 0;
		this.flours = [
			...this.flours,
			createRow(
				first ? 'Tipo 00' : 'Fuldkornsmel',
				first ? 100 : 0,
				'flour',
				first ? 'tipo-00' : 'whole-wheat'
			)
		];
	}

	addExtra(type: DoughIngredientRow['type'] = 'other') {
		if (type === 'seed') {
			this.extras = [...this.extras, createRow('Solsikkefrø', 10, 'seed', 'sunflower')];
			return;
		}
		this.extras = [
			...this.extras,
			createRow(
				type === 'water' ? 'Tilbageholdt vand' : 'Ny ingrediens',
				type === 'water' ? 5 : 0,
				type
			)
		];
	}

	updateRow(
		collection: 'flours' | 'extras',
		id: string,
		patch: Partial<Omit<DoughIngredientRow, 'id'>>
	) {
		const rows = this[collection].map((row) => (row.id === id ? { ...row, ...patch } : row));
		this[collection] = rows;
	}

	removeRow(collection: 'flours' | 'extras', id: string) {
		this[collection] = this[collection].filter((row) => row.id !== id);
	}

	/**
	 * Restore a saved plan. Deadlines are not saved — the hours are — so the plan
	 * comes back as a duration and can be laid on a new deadline.
	 */
	load(state: DoughPlannerState, name: string) {
		this.name = name;
		this.leavening = state.leavening ?? 'yeast';
		this.hydrationPercentage = state.hydrationPercentage;
		this.targetHydrationPercentage =
			this.leavening === 'sourdough'
				? Math.round(
						sourdoughOverallHydration({
							hydrationPercentage: state.hydrationPercentage,
							starterPercentage: state.starterPercentage ?? 20,
							starterHydrationPercentage: state.starterHydrationPercentage ?? 100
						}) * 10
					) / 10
				: state.hydrationPercentage;
		this.saltPercentage = state.saltPercentage;
		this.oilPercentage = state.oilPercentage ?? 0;
		this.sugarPercentage = state.sugarPercentage ?? 0;
		this.setYeastType(state.yeastType);
		this.roomHours = state.roomHours;
		this.fridgeHours = state.fridgeHours;
		this.temperHours = state.temperHours ?? 0;
		this.roomTemperature = state.roomTemperature ?? REFERENCE_ROOM_TEMPERATURE;
		this.doughTemperature = state.doughTemperature ?? 24;
		this.autolyseHours =
			state.autolyseHours && state.autolyseHours > 0 ? state.autolyseHours : 0.75;
		this.autolyseEnabled = Boolean(state.autolyseHours && state.autolyseHours > 0);
		this.flours = state.flours ? [...state.flours] : [];
		// Plans saved by the first version named a water row "Vand (autolyse)".
		// Water rows now mean held-back water, so the name follows the meaning.
		this.extras = (state.extras ?? []).map((row) =>
			row.type === 'water' && row.name === 'Vand (autolyse)'
				? { ...row, name: 'Tilbageholdt vand' }
				: { ...row }
		);
		this.starterPercentage = state.starterPercentage ?? 20;
		this.starterHydrationPercentage = state.starterHydrationPercentage ?? 100;
		this.predoughEnabled = Boolean(state.predough);
		if (state.predough) this.predough = { ...state.predough };
		this.styleId = state.styleId ?? 'custom';
		this.timeMode = 'duration';

		const sizing = state.sizing;
		this.sizingMode = sizing?.mode ?? 'flour';
		this.flourWeight = sizing?.flourWeight ?? state.flourWeight;
		this.doughWeight = sizing?.doughWeight ?? 0;
		this.ballCount = sizing?.ballCount ?? 6;
		this.ballWeight = sizing?.ballWeight ?? 260;
	}
}

export const workbench = new DoughWorkbench();
