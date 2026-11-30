const { test, expect } = require('@playwright/test');

/*
 * Apps can render the widget inside their own <form> (e.g. an edit page).
 * A <button> without a type is a submit button, so clicking any widget
 * button there would submit the app's form and navigate away. These tests
 * mount the widget inside the fixture's <form> and check that no widget
 * button submits it.
 */

const ATTRIBUTES = {
  tabs: [
    {
      name: 'Settings',
      fields: [
        { id: 'volume', name: 'Volume', type: 'numeric', units: ['uL'], defaultUnit: 'uL' },
      ],
    },
    {
      name: 'Amplicons',
      fields: [
        {
          id: 'amplicons',
          name: 'Amplicons',
          type: 'multiplex',
          options: [
            { id: 11, text: 'Amplicon_A' },
            { id: 12, text: 'Amplicon_B' },
          ],
          multiplexFields: [
            { id: 'primer', name: 'Primer conc', type: 'numeric' },
          ],
        },
      ],
    },
  ],
};

const PLATE = {
  wells: {
    A1: { volume: 10, amplicons: [{ amplicons: 11, primer: 2 }] },
    A2: { volume: 20, amplicons: [{ amplicons: 12, primer: 3 }] },
  },
  checkboxes: ['volume', 'amplicons'],
};

async function createWidget(page) {
  await page.goto('/test/e2e/fixture.html');
  const containerId = await page.evaluate(({ attributes, plate }) => {
    const id = window.PM.create({ numRows: 8, numCols: 12, attributes });
    const widget = jQuery('#' + id);
    widget.plateMap('loadPlate', plate);
    // Selected wells give the Manage dialog items, so it shows its
    // Delete Checked Items button as well as Cancel
    widget.plateMap('setSelectedAddresses', ['A1', 'A2']);
    return id;
  }, { attributes: ATTRIBUTES, plate: PLATE });
  return page.locator('#' + containerId);
}

// HTMLElement.click() runs the browser's default action for a button,
// including form submission, even when the button sits in a hidden tab.
async function clickButton(button) {
  await button.evaluate((el) => el.click());
}

async function submitCount(page) {
  return page.evaluate(() => window.PM.submitCount);
}

test('the fixture detects a form submission', async ({ page }) => {
  await page.goto('/test/e2e/fixture.html');
  await page.evaluate(() => {
    const untyped = document.createElement('button');
    document.getElementById('widgets-container').appendChild(untyped);
    untyped.click();
  });
  expect(await submitCount(page)).toBe(1);
});

test('no widget button submits a surrounding form', async ({ page }) => {
  const widget = await createWidget(page);

  // Manage dialog: opened twice because each button in it closes it
  const manage = widget.locator('.plate-setup-remove-all-button');
  await expect(manage).toHaveCount(1);

  await clickButton(manage);
  expect(await submitCount(page), 'Manage… submitted the form').toBe(0);
  await clickButton(widget.locator('.plate-modal button', { hasText: 'Cancel' }));
  expect(await submitCount(page), 'Cancel submitted the form').toBe(0);

  await clickButton(manage);
  await clickButton(widget.locator('.plate-modal .multiple-field-manage-delete-button'));
  expect(await submitCount(page), 'Delete Checked Items submitted the form').toBe(0);

  const colorButtons = widget.locator('button.plate-setup-color-text');
  expect(await colorButtons.count()).toBeGreaterThan(0);
  for (const button of await colorButtons.all()) {
    await clickButton(button);
    expect(await submitCount(page), 'a color-group button submitted the form').toBe(0);
  }

  // Clear last, so the buttons above still have data to act on
  for (const label of ['Copy', 'Paste', 'Undo', 'Redo', 'Export CSV', 'Copy To Clipboard', 'Clear']) {
    const button = widget.locator('button.plate-setup-button', { hasText: new RegExp('^' + label + '$') });
    await expect(button, `${label} button`).toHaveCount(1);
    await clickButton(button);
    expect(await submitCount(page), `${label} submitted the form`).toBe(0);
  }
});

test('every widget button is created with type="button"', async ({ page }) => {
  const widget = await createWidget(page);
  // Open the Manage dialog so its buttons exist too
  await clickButton(widget.locator('.plate-setup-remove-all-button'));
  await expect(widget.locator('.plate-modal button')).toHaveCount(2);

  const buttons = await widget.locator('button').evaluateAll((els) =>
    els.map((el) => ({ text: el.textContent.trim(), type: el.type })));
  expect(buttons.length).toBeGreaterThanOrEqual(10);
  expect(buttons.filter((b) => b.type !== 'button')).toEqual([]);
});
