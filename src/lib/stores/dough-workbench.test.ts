import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
	DoughWorkbench,
	readyAtFromClock,
	sameDayReadyAt,
	toDatetimeLocal
} from '$lib/stores/dough-workbench.svelte';
import type { DoughPlannerState } from '$lib/utils/dough-planner';

const NOW = new Date(2026, 5, 12, 10, 0, 0);

describe('readyAtFromClock', () => {
	test('a clock time later today lands today', () => {
		expect(readyAtFromClock('18:00', NOW)).toEqual(new Date(2026, 5, 12, 18, 0));
	});

	test('a clock time already past lands tomorrow', () => {
		expect(readyAtFromClock('09:00', NOW)).toEqual(new Date(2026, 5, 13, 9, 0));
	});

	test('exactly now is not strictly after now, so it lands tomorrow', () => {
		expect(readyAtFromClock('10:00', NOW)).toEqual(new Date(2026, 5, 13, 10, 0));
	});

	test.each(['', 'abc'])('returns null for %j', (value) => {
		expect(readyAtFromClock(value, NOW)).toBeNull();
	});
});

describe('sameDayReadyAt', () => {
	const AFTERNOON = new Date(2026, 5, 12, 16, 30, 0);

	test('a clock time leaving less than the lead rolls to tomorrow', () => {
		expect(sameDayReadyAt('18:00', AFTERNOON, 2)).toEqual(new Date(2026, 5, 13, 18, 0));
	});

	test('a clock time leaving enough lead stays today', () => {
		expect(sameDayReadyAt('19:00', AFTERNOON, 2)).toEqual(new Date(2026, 5, 12, 19, 0));
	});

	test('exactly the lead counts as enough', () => {
		expect(sameDayReadyAt('18:30', AFTERNOON, 2)).toEqual(new Date(2026, 5, 12, 18, 30));
	});

	test('a past clock time with no lead lands tomorrow', () => {
		expect(sameDayReadyAt('16:00', AFTERNOON, 0)).toEqual(new Date(2026, 5, 13, 16, 0));
	});

	test.each(['', 'abc', '25:00', '10:61'])('returns null for %j', (value) => {
		expect(sameDayReadyAt(value, AFTERNOON, 2)).toBeNull();
	});
});

describe('same-day ready time with too little lead', () => {
	const LATE = new Date(2026, 5, 12, 16, 30, 0);
	let workbench: DoughWorkbench;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(LATE);
		workbench = new DoughWorkbench();
		workbench.nowMs = LATE.getTime();
		workbench.autolyseEnabled = false;
		workbench.readyAtValue = '2026-06-13T18:00';
		workbench.timeMode = 'deadline';
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('applyStyle same-day keeps tomorrow when today would leave under the minimum', () => {
		workbench.applyStyle('same-day');
		expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
	});

	test('applyStyle same-day counts the autolyse window in the lead', () => {
		const at = new Date(2026, 5, 12, 15, 30, 0);
		vi.setSystemTime(at);
		workbench.nowMs = at.getTime();
		workbench.autolyseEnabled = true;
		workbench.autolyseMinutes = 45;
		workbench.readyAtValue = '2026-06-13T18:00';
		workbench.applyStyle('same-day');
		expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
	});

	test('setReadyClock under same-day rolls a too-close time to tomorrow', () => {
		workbench.styleId = 'same-day';
		workbench.setReadyClock('18:00');
		expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
		workbench.setReadyClock('19:00');
		expect(workbench.readyAtValue).toBe('2026-06-12T19:00');
	});

	test('setReadyClock under another style keeps the plain next occurrence', () => {
		workbench.styleId = 'cold-overnight';
		workbench.setReadyClock('18:00');
		expect(workbench.readyAtValue).toBe('2026-06-12T18:00');
	});
});

describe('setTimeMode', () => {
	let workbench: DoughWorkbench;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		workbench = new DoughWorkbench();
		workbench.nowMs = NOW.getTime();
		workbench.autolyseEnabled = false;
		workbench.readyAtValue = '2026-06-19T18:00';
		workbench.timeMode = 'duration';
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('switching to deadline with same-day re-anchors a far-out ready time', () => {
		workbench.styleId = 'same-day';
		workbench.setTimeMode('deadline');
		expect(workbench.timeMode).toBe('deadline');
		expect(workbench.readyAtValue).toBe('2026-06-12T18:00');
	});

	test('switching to deadline with cold-overnight leaves the ready time', () => {
		workbench.styleId = 'cold-overnight';
		workbench.setTimeMode('deadline');
		expect(workbench.timeMode).toBe('deadline');
		expect(workbench.readyAtValue).toBe('2026-06-19T18:00');
	});

	test('switching to duration does not touch the ready time', () => {
		workbench.styleId = 'same-day';
		workbench.timeMode = 'deadline';
		workbench.setTimeMode('duration');
		expect(workbench.timeMode).toBe('duration');
		expect(workbench.readyAtValue).toBe('2026-06-19T18:00');
	});
});

describe('ready clock on the workbench', () => {
	let workbench: DoughWorkbench;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		workbench = new DoughWorkbench();
		workbench.nowMs = NOW.getTime();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('readyClockValue is the HH:MM of readyAtValue', () => {
		workbench.readyAtValue = '2026-06-13T18:30';
		expect(workbench.readyClockValue).toBe('18:30');
	});

	test('readyClockValue is empty without a ready time', () => {
		workbench.readyAtValue = '';
		expect(workbench.readyClockValue).toBe('');
	});

	test('setReadyClock picks the next occurrence of the clock time', () => {
		workbench.setReadyClock('18:00');
		expect(workbench.readyAtValue).toBe(toDatetimeLocal(new Date(2026, 5, 12, 18, 0)));
		workbench.setReadyClock('09:00');
		expect(workbench.readyAtValue).toBe('2026-06-13T09:00');
	});

	test('setReadyClock ignores invalid input', () => {
		workbench.readyAtValue = '2026-06-13T18:00';
		workbench.setReadyClock('');
		workbench.setReadyClock('abc');
		expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
	});
});

describe('applyStyle and the ready time', () => {
	let workbench: DoughWorkbench;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		workbench = new DoughWorkbench();
		workbench.nowMs = NOW.getTime();
		workbench.readyAtValue = '2026-06-13T18:00';
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('same-day in deadline mode re-anchors the ready time to the next occurrence today', () => {
		workbench.timeMode = 'deadline';
		workbench.applyStyle('same-day');
		expect(workbench.readyAtValue).toBe('2026-06-12T18:00');
	});

	test('same-day in duration mode leaves the ready time alone', () => {
		workbench.timeMode = 'duration';
		workbench.applyStyle('same-day');
		expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
	});

	test.each(['overnight-room', 'cold-overnight', 'cold-48', 'custom'] as const)(
		'%s never changes the ready time',
		(id) => {
			workbench.timeMode = 'deadline';
			workbench.applyStyle(id as never);
			expect(workbench.readyAtValue).toBe('2026-06-13T18:00');
		}
	);
});

describe('autolyse in minutes', () => {
	test('the default 0.75 hours reads as 45 minutes', () => {
		expect(new DoughWorkbench().autolyseMinutes).toBe(45);
	});

	test('setting minutes stores hours', () => {
		const workbench = new DoughWorkbench();
		workbench.autolyseMinutes = 30;
		expect(workbench.autolyseHours).toBe(0.5);
		expect(workbench.autolyseMinutes).toBe(30);
	});

	test('rounds fractional hours to whole minutes', () => {
		const workbench = new DoughWorkbench();
		workbench.autolyseHours = 0.3333;
		expect(workbench.autolyseMinutes).toBe(20);
	});
});

describe('clearing the autolyse field', () => {
	test.each([null, Number.NaN, undefined])('%s leaves autolyseHours unchanged', (value) => {
		const workbench = new DoughWorkbench();
		workbench.autolyseMinutes = value as unknown as number;
		expect(workbench.autolyseHours).toBe(0.75);
	});
});

function sourdoughBench() {
	const bench = new DoughWorkbench();
	bench.leavening = 'sourdough';
	bench.sizingMode = 'flour';
	bench.flourWeight = 1000;
	bench.starterPercentage = 20;
	bench.starterHydrationPercentage = 100;
	bench.hydrationPercentage = 70;
	bench.targetHydrationPercentage = 70;
	return bench;
}

describe('DoughWorkbench target hydration', () => {
	test('has no delta or overall hydration for yeast', () => {
		const bench = new DoughWorkbench();
		bench.leavening = 'yeast';
		bench.targetHydrationPercentage = 80;
		expect(bench.hydrationDelta).toBeNull();
		expect(bench.overallHydration).toBeNull();
	});

	test('reports the overall hydration of a sourdough, starter flour included', () => {
		expect(sourdoughBench().overallHydration).toBe(63.6);
	});

	test('reports the water needed to reach the target overall hydration', () => {
		expect(sourdoughBench().hydrationDelta).toBe(70);
	});

	test('reports a negative delta when the dough is wetter than the target', () => {
		const bench = sourdoughBench();
		bench.targetHydrationPercentage = 60;
		expect(bench.hydrationDelta).toBeLessThan(0);
		expect(Number.isInteger(bench.hydrationDelta)).toBe(true);
	});

	test('a freshly loaded sourdough plan reads on target', () => {
		const bench = new DoughWorkbench();
		const state: DoughPlannerState = {
			flourWeight: 1000,
			hydrationPercentage: 70,
			saltPercentage: 2,
			oilPercentage: 0,
			sugarPercentage: 0,
			yeastType: 'instant',
			roomHours: 4,
			fridgeHours: 0,
			leavening: 'sourdough',
			starterPercentage: 20,
			starterHydrationPercentage: 100,
			sizing: { mode: 'flour', flourWeight: 1000, doughWeight: 0, ballCount: 6, ballWeight: 260 }
		};
		bench.load(state, 'Surdej');
		expect(bench.targetHydrationPercentage).toBe(63.6);
		expect(bench.hydrationDelta).toBe(0);
	});

	test.each([1000, 5000])(
		'a loaded sourdough plan at %i g flour reads exactly on target',
		(flour) => {
			const bench = new DoughWorkbench();
			bench.load(
				{
					flourWeight: flour,
					hydrationPercentage: 70,
					saltPercentage: 2,
					oilPercentage: 0,
					sugarPercentage: 0,
					yeastType: 'instant',
					roomHours: 4,
					fridgeHours: 0,
					leavening: 'sourdough',
					starterPercentage: 20,
					starterHydrationPercentage: 100,
					sizing: {
						mode: 'flour',
						flourWeight: flour,
						doughWeight: 0,
						ballCount: 6,
						ballWeight: 260
					}
				},
				'Surdej'
			);
			expect(bench.hydrationDelta).toBe(0);
		}
	);

	test('switching to sourdough seeds the target from the overall hydration', () => {
		const bench = new DoughWorkbench();
		bench.setLeavening('sourdough');
		expect(bench.leavening).toBe('sourdough');
		expect(bench.overallHydration).not.toBeNull();
		expect(bench.targetHydrationPercentage).toBeCloseTo(bench.overallHydration ?? -1, 5);
		expect(bench.hydrationDelta).toBe(0);
	});

	test('switching to yeast only sets the leavening', () => {
		const bench = new DoughWorkbench();
		bench.setLeavening('sourdough');
		bench.setLeavening('yeast');
		expect(bench.leavening).toBe('yeast');
		expect(bench.hydrationDelta).toBeNull();
	});
});
