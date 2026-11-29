import { test, expect } from '@playwright/test';

test.describe('Home Page', () => {
	test('should render the page and navigate', async ({ page }) => {
		await page.goto('/');
		await page.waitForLoadState('networkidle');
		await expect(page).toHaveTitle(/Opskrifter - Pizza Tool/);
	});
});

test.describe('Reference Page', () => {
	test('should render and display tabs', async ({ page }) => {
		await page.goto('/reference');
		await page.waitForLoadState('networkidle');

		// Check title
		await expect(page).toHaveTitle(/Reference - Pizza Tool/);

		// Check heading
		const heading = page.getByRole('heading', { name: 'Reference' });
		await expect(heading).toBeVisible();

		// Check all tabs are visible
		await expect(page.getByRole('button', { name: 'Pizzaer' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Mel' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Sauce' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Tips' })).toBeVisible();
	});

	test('should switch tabs when clicked', async ({ page }) => {
		await page.goto('/reference');
		await page.waitForLoadState('networkidle');

		const melTab = page.getByRole('button', { name: 'Mel' });
		await melTab.click();
		await expect(melTab).toHaveClass(/active/);
	});
});

test.describe('Timers Page', () => {
	test('should render timer page', async ({ page }) => {
		await page.goto('/timers');
		await page.waitForLoadState('networkidle');

		// Check title
		await expect(page).toHaveTitle(/Timere - Pizza Tool/);

		// Check main heading
		const heading = page.getByRole('heading', { name: 'Timere', exact: true });
		await expect(heading).toBeVisible();

		// Check section heading
		const sectionHeading = page.getByRole('heading', { name: 'Opret ny timer' });
		await expect(sectionHeading).toBeVisible();
	});
});

test.describe('Dough Planner Page', () => {
	test('should render the planner', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await expect(page).toHaveTitle(/Dej - Pizza Tool/);
		await expect(page.getByRole('heading', { name: 'Planlæg dejen' })).toBeVisible();
		await expect(page.getByTestId('dough-result')).toContainText('Resultat');
	});

	test('should only offer a target hydration for sourdough', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const target = page.getByLabel('Mål for samlet hydration i procent');
		const againstTarget = page.locator('.stat', { hasText: 'Mod mål' });

		await page.getByRole('button', { name: 'Gær', exact: true }).click();
		await page.getByRole('button', { name: 'Melvægt' }).click();
		await expect(target).toBeHidden();
		await expect(page.getByText('Mål for samlet hydration')).toBeHidden();
		await expect(againstTarget).toBeHidden();

		await page.getByRole('button', { name: 'Surdej', exact: true }).click();
		await expect(target).toBeVisible();
		await expect(againstTarget).toBeVisible();
	});

	test('a fresh switch to sourdough reads on target', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Surdej', exact: true }).click();
		await expect(page.locator('.hint', { hasText: 'Samlet hydration er' })).toContainText(
			'Du er på målet'
		);
	});

	test('shows the ball weight in whole grams in ball mode', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const perBall = page.getByTestId('dough-result').locator('.stat', { hasText: 'Pr. kugle' });
		await expect(perBall).toBeVisible();
		await expect(perBall).not.toHaveText(/\d+\.\d{2} g/);
	});

	test('should switch to planning from a deadline', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Klar til' }).click();
		await expect(page.getByLabel('Tidspunkt dejen skal være klar')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Natten over, stuetemperatur' })).toBeVisible();
	});

	test('same day asks only for a clock time and hides empty fridge cells', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Klar til' }).click();
		await page.getByRole('button', { name: 'Samme dag' }).click();

		await expect(
			page.locator('input[type="time"][aria-label="Klokkeslæt dejen skal være klar"]')
		).toBeVisible();
		await expect(page.locator('input[type="datetime-local"]')).not.toBeVisible();

		const readout = page.getByTestId('split-readout');
		await expect(readout).not.toContainText('Køleskab');
		await expect(readout).not.toContainText('Temperering');
		await expect(readout).toContainText(/Start kl\./);
	});

	test('same day hides fridge and temper hours in duration mode', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Jeg har timer' }).click();
		await page.getByRole('button', { name: 'Samme dag' }).click();

		await expect(page.getByLabel('Hævetid ved stuetemperatur i timer')).toBeVisible();
		await expect(page.getByLabel('Timer i køleskab')).not.toBeVisible();
		await expect(page.getByLabel('Timer til temperering')).not.toBeVisible();

		await page.getByRole('button', { name: 'Kold, natten over' }).click();
		await expect(page.getByLabel('Timer i køleskab')).toBeVisible();
		await expect(page.getByLabel('Timer til temperering')).toBeVisible();
	});

	test('same day room hours input is bounded by the style range', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Jeg har timer' }).click();
		await page.getByRole('button', { name: 'Samme dag' }).click();

		const room = page.getByLabel('Hævetid ved stuetemperatur i timer');
		await expect(room).toHaveAttribute('min', '2');
		await expect(room).toHaveAttribute('max', '10');
	});

	test('same day then a deadline shows no leftover notice', async ({ page }) => {
		// The default ready time is 18:00: pin noon so the 6 h window fits same-day's 2-10 h
		await page.clock.setFixedTime(new Date('2026-06-12T12:00:00'));
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Jeg har timer' }).click();
		await page.getByRole('button', { name: 'Samme dag' }).click();
		await page.getByRole('button', { name: 'Klar til' }).click();

		await expect(page.getByTestId('split-readout')).toBeVisible();
		await expect(page.getByText('bliver ikke brugt')).toHaveCount(0);
	});

	test('autolyse is entered in minutes', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByLabel('Brug autolyse').check();

		const minutes = page.getByLabel('Autolyse i minutter');
		await expect(minutes).toBeVisible();
		await expect(minutes).toHaveValue('45');
		await expect(page.getByTestId('dough-form')).toContainText('min');
	});

	test('the temper explanation only shows for styles that use the fridge', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const note = page.getByText(/^Tempereringen tælles med/);
		await page.getByRole('button', { name: 'Samme dag' }).click();
		await expect(note).not.toBeVisible();
		await page.getByRole('button', { name: 'Kold, natten over' }).click();
		await expect(note).toBeVisible();
	});

	test('should size the dough in balls', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByLabel('Antal kugler').fill('4');
		await page.getByLabel('Vægt pr. kugle i gram').fill('250');
		await expect(page.getByTestId('dough-form')).toContainText('mel');
	});

	test('should add an autolyse rest without changing the weights', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const total = page.locator('.stat', { hasText: 'Samlet dej' });
		const before = await total.innerText();

		await page.getByLabel('Brug autolyse').check();

		await expect(page.getByTestId('dough-result')).toContainText('Bland mel og vand');
		await expect(page.getByTestId('dough-result')).toContainText('Tilsæt gær og salt');
		await expect(total).toHaveText(before);
	});
	test('should warn when the flour blend gets too weak to hold seeds', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const panel = page.getByTestId('dough-result');
		await expect(panel).not.toContainText('Dejens styrke');

		await page.getByRole('button', { name: '+ Tilføj mel' }).click();
		await page.getByRole('button', { name: '+ Tilføj mel' }).click();
		const shares = page.locator('.row.wide input[type="number"]');
		await shares.nth(0).fill('50');
		await shares.nth(1).fill('50');
		await page.locator('.row.wide select').nth(1).selectOption('rye');

		await expect(panel).toContainText('Dejens styrke');
		await expect(panel).toContainText('50 % rugmel');
		await expect(panel).toContainText('50 % fuldkorn');
	});

	test('should work out the water thirsty seeds will bind', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: '+ Frø/kerner' }).click();
		await page.locator('select[id$="-seed"]').first().selectOption('chia');

		const panel = page.getByTestId('dough-result');
		// Soak first, and say how much water — then the fallback for no time to soak
		await expect(panel).toContainText('chiafrø skal i blød først');
		await expect(panel).toContainText('Har du ikke tid til at lægge dem i blød?');
	});
	test('should account for the dough temperature after kneading', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const panel = page.getByTestId('dough-result');
		await expect(panel).toContainText('På vej i køleskabet');
		await expect(panel).toContainText('Skal på køl senest');

		const probe = page.getByLabel('Dejtemperatur efter æltning i celsius');
		await probe.fill('22');
		const cool = await panel.innerText();
		await probe.fill('29');
		const warm = await panel.innerText();

		// A warmer dough ferments faster, so the same schedule needs less yeast
		expect(cool).not.toEqual(warm);
	});

	test('should explain why the dough should not run too warm', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		const form = page.getByTestId('dough-form');
		await page.getByLabel('Dejtemperatur efter æltning i celsius').fill('30');
		// 30 °C against the 27 °C ceiling, at a doubling every 8 °C: 2^(3/8) ≈ 1.30
		await expect(form).toContainText('30 % hurtigere');

		// Visibility, not text: a closed <details> still has its text in the DOM
		const reason = page.getByText('Gæren tager ikke skade');
		await expect(reason).toBeHidden();
		await page.getByText('Hvorfor 24-27 °C?').click();
		await expect(reason).toBeVisible();
	});

	test('should show the weight of fresh yeast instead of repeating instant yeast', async ({
		page
	}) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByLabel('Gærtype').selectOption({ label: 'Instant gær' });

		const card = page.getByTestId('dough-result').locator('.highlight').first();
		await expect(card).toContainText(/Svarer til [\d.,]+ g frisk gær/);
		await expect(card).not.toContainText('% instant gær');
	});

	test('should put held-back water on the timeline', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: '+ Hold vand tilbage' }).click();
		const panel = page.getByTestId('dough-result');
		await expect(panel).toContainText('Tilbageholdt vand');
		await expect(panel).toContainText('det tilbageholdte vand til sidst');
	});

	test('should show the flour weight as a whole number of grams', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Kugler' }).click();
		await page.getByLabel('Antal kugler').fill('6');
		await page.getByLabel('Vægt pr. kugle i gram').fill('285');
		await page.getByLabel('Hydration i procent').fill('75');

		const sizing = page.getByRole('region', { name: 'Hvor meget' });
		const derived = sizing.getByText(/Svarer til/);
		await expect(derived).toHaveText(/Svarer til \d+ g mel|Svarer til [\d.]+ kg mel/);
		await expect(derived).not.toHaveText(/\d+\.\d{2} g mel/);
	});

	test('should mark the chosen quick-pick size as pressed', async ({ page }) => {
		await page.goto('/dough');
		await page.waitForLoadState('networkidle');

		await page.getByRole('button', { name: 'Kugler' }).click();
		const quickPicks = page.getByRole('group', { name: 'Hurtigvalg' });
		await expect(quickPicks).toBeVisible();

		await quickPicks.getByRole('button', { name: /^Medium/ }).click();

		await expect(quickPicks.getByRole('button', { name: /^Medium/ })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		for (const name of [/^Lille/, /^Stor/, /^XL/, /^Boller\/brød/]) {
			await expect(quickPicks.getByRole('button', { name })).toHaveAttribute(
				'aria-pressed',
				'false'
			);
		}
	});
});

test.describe('Theme', () => {
	test('cycles automatic, light and dark, and remembers the choice', async ({ page }) => {
		await page.goto('/');
		await page.waitForLoadState('networkidle');

		const root = page.locator('html');
		const button = page.getByRole('button', { name: /^Tema:/ });

		// A fresh visitor follows the device: no override on <html>
		await expect(button).toHaveAttribute('aria-label', /Tema: Automatisk/);
		await expect(root).not.toHaveAttribute('data-theme');

		await button.click();
		await expect(root).toHaveAttribute('data-theme', 'light');

		await button.click();
		await expect(root).toHaveAttribute('data-theme', 'dark');

		await page.reload();
		await expect(root).toHaveAttribute('data-theme', 'dark');

		await page.getByRole('button', { name: /^Tema:/ }).click();
		await expect(root).not.toHaveAttribute('data-theme');
	});

	test('the inline script applies the stored theme before the app runs', async ({ browser }) => {
		// The app's own $effect also sets data-theme once it boots, which would
		// mask a missing or broken pre-paint script. With the app's JavaScript
		// blocked, only the inline script in app.html can have set it.
		const context = await browser.newContext({ serviceWorkers: 'block' });
		await context.addInitScript(() =>
			localStorage.setItem('pizza-tool-preferences', JSON.stringify({ colorTheme: 'dark' }))
		);
		const page = await context.newPage();
		await page.route('**/_app/**', (route) => route.abort());

		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		// Proof the app never ran: its header is not on the page
		await expect(page.locator('header')).toHaveCount(0);
		await context.close();
	});

	test('an explicit light choice beats a dark device', async ({ browser }) => {
		const context = await browser.newContext({ colorScheme: 'dark' });
		const page = await context.newPage();
		await page.goto('/');
		await page.waitForLoadState('networkidle');

		const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
		const darkBackground = await background();

		await page.getByRole('button', { name: /^Tema:/ }).click();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		expect(await background()).not.toEqual(darkBackground);
		await context.close();
	});
});
