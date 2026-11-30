const { test, expect } = require('@playwright/test');

/*
 * When a <form> has a submit button, pressing Enter in one of its text
 * inputs submits it ("implicit submission"). Apps can render the widget
 * inside such a form (e.g. an edit page with a Save button), so Enter in a
 * widget input must not submit the app's form. These tests press real keys
 * in each kind of widget control and check that the form isn't submitted,
 * that typed values are still saved, and that the page's own inputs are
 * left alone.
 */

const ATTRIBUTES = {
  tabs: [
    {
      name: 'Settings',
      fields: [
        { id: 'name', name: 'Name', type: 'text' },
        { id: 'volume', name: 'Volume', type: 'numeric', units: ['uL', 'mL'], defaultUnit: 'uL' },
        { id: 'pol', name: 'Polymerase', type: 'multiselect', options: [{ id: 1, text: 'Taq' }, { id: 2, text: 'Q5' }] },
        { id: 'kind', name: 'Kind', type: 'select', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] },
        { id: 'on_ice', name: 'On Ice', type: 'boolean' },
        {
          id: 'amplicons',
          name: 'Amplicons',
          type: 'multiplex',
          options: [{ id: 11, text: 'Amplicon_A' }, { id: 12, text: 'Amplicon_B' }],
          multiplexFields: [
            { id: 'primer', name: 'Primer conc', type: 'numeric' },
            { id: 'label', name: 'Label', type: 'text' },
          ],
        },
      ],
    },
  ],
};

const PLATE = {
  wells: {
    A1: { amplicons: [{ amplicons: 11, primer: 1, label: 'first' }] },
  },
  checkboxes: [],
};

// Creates a widget in the fixture's form, loads PLATE and selects A1.
// Returns a locator for the widget's container.
async function createWidget(page) {
  const containerId = await page.evaluate(({ attributes, plate }) => {
    const id = window.PM.create({ numRows: 8, numCols: 12, attributes });
    const widget = jQuery('#' + id);
    widget.plateMap('loadPlate', plate);
    widget.plateMap('setSelectedAddresses', ['A1']);
    return id;
  }, { attributes: ATTRIBUTES, plate: PLATE });
  return page.locator('#' + containerId);
}

async function setup(page) {
  await page.goto('/test/e2e/fixture.html');
  await page.evaluate(() => window.PM.addHostControls());
}

async function submitCount(page) {
  return page.evaluate(() => window.PM.submitCount);
}

// Field input ids are the field ids, which repeat across widgets on one
// page, so always look them up inside a widget's container
function fieldInput(widget, fieldId) {
  return widget.locator(`input[id="${fieldId}"]`);
}

async function wellA1(widget) {
  return widget.evaluate((el) => jQuery(el).plateMap('getPlate').wells.A1);
}

test('the fixture detects Enter submitting the form', async ({ page }) => {
  await setup(page);
  await page.locator('#host-input').press('Enter');
  expect(await submitCount(page)).toBe(1);
});

test('Enter in a widget text or numeric input does not submit a surrounding form', async ({ page }) => {
  await setup(page);
  const widget = await createWidget(page);

  for (const fieldId of ['name', 'volume', 'amplicons_primer', 'amplicons_label']) {
    const input = fieldInput(widget, fieldId);
    await expect(input, `${fieldId} input`).toBeEnabled();
    await input.click();
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    expect(await submitCount(page), `Enter in ${fieldId} submitted the form`).toBe(0);
  }
});

test('Enter still saves the typed value, and typing continues to work after it', async ({ page }) => {
  await setup(page);
  const widget = await createWidget(page);

  const name = fieldInput(widget, 'name');
  await name.click();
  await page.keyboard.type('Taq buffer');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' 2');

  const volume = fieldInput(widget, 'volume');
  await volume.click();
  await page.keyboard.type('12.5');
  await page.keyboard.press('Enter');

  const primer = fieldInput(widget, 'amplicons_primer');
  await primer.fill('');
  await primer.click();
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');

  expect(await submitCount(page)).toBe(0);
  const well = await wellA1(widget);
  expect(well.name).toBe('Taq buffer 2');
  expect(well.volume).toEqual({ value: 12.5, unit: 'uL' });
  expect(well.amplicons).toEqual([{ amplicons: 11, primer: 7, label: 'first' }]);
});

test('Enter in the select2 controls does not submit a surrounding form', async ({ page }) => {
  await setup(page);
  const widget = await createWidget(page);

  // Multiselect: Enter opens the dropdown, then picks the highlighted option
  const polSearch = widget.locator('[id="pol"] + .select2 .select2-search__field');
  await polSearch.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  expect(await submitCount(page), 'Enter in the multiselect submitted the form').toBe(0);

  // Single selects (select, boolean, units): Enter opens, then picks
  for (const selectId of ['kind', 'on_ice', 'volumeUnits']) {
    await widget.locator(`[id="${selectId}"] + .select2 .select2-selection`).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    expect(await submitCount(page), `Enter in ${selectId} submitted the form`).toBe(0);
  }
});

test('Enter on a widget button or a Manage dialog checkbox does not submit a surrounding form', async ({ page }) => {
  await setup(page);
  const widget = await createWidget(page);

  await widget.locator('button.plate-setup-button', { hasText: /^Undo$/ }).focus();
  await page.keyboard.press('Enter');
  expect(await submitCount(page), 'Enter on Undo submitted the form').toBe(0);

  await widget.locator('.plate-setup-remove-all-button', { hasText: 'Manage Amplicons' }).click();
  const checkbox = widget.locator('.plate-modal input[type="checkbox"]').first();
  await checkbox.focus();
  await page.keyboard.press('Enter');
  expect(await submitCount(page), 'Enter on a Manage dialog checkbox submitted the form').toBe(0);
});

test("Enter in the page's own input still submits the form", async ({ page }) => {
  await setup(page);
  await createWidget(page);
  await page.locator('#host-input').press('Enter');
  expect(await submitCount(page)).toBe(1);
});

test('each widget on a page cancels Enter in its own inputs', async ({ page }) => {
  await setup(page);
  // Checked directly on each widget's input (as in the composition test
  // below), with no plate data loaded
  const ids = await page.evaluate((attributes) => [
    window.PM.create({ numRows: 8, numCols: 12, attributes }),
    window.PM.create({ numRows: 8, numCols: 12, attributes }),
  ], ATTRIBUTES);

  for (const id of ids) {
    const defaultPrevented = await fieldInput(page.locator('#' + id), 'name').evaluate((input) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(defaultPrevented, `widget ${id}`).toBe(true);
  }
});

test('Enter that finishes an input-method composition is left to the browser', async ({ page }) => {
  await setup(page);
  const widget = await createWidget(page);

  // Synthetic events can't trigger a real submission, so check whether the
  // widget cancels them: it should cancel a plain Enter, but not an Enter
  // that commits text being composed (e.g. Japanese or Chinese input)
  const defaultPrevented = await fieldInput(widget, 'name').evaluate((input) => {
    const press = (init) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
      input.dispatchEvent(event);
      return event.defaultPrevented;
    };
    return {
      plain: press({ keyCode: 13 }),
      composing: press({ keyCode: 229, isComposing: true }),
    };
  });
  expect(defaultPrevented).toEqual({ plain: true, composing: false });
});
