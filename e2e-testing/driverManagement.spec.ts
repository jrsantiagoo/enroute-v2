import { test, expect, Page, Response } from '@playwright/test';

// Suite 16: Driver Management UI (issue #12). Titles that start with a case number (16-15)
// implement that case in the STSWENG automation test plan. The page reads the real driver API, so
// the cases that change data create their own drivers with unique IDs and narrow the table to them
// with the search box. That keeps them independent of the seed data and of each other.

const API = 'http://localhost:8080';

// Driver List columns, 1-based for :nth-child.
const COLUMN = {
  driverId: 1,
  contact: 2,
  license: 3,
  distance: 6,
  status: 8,
} as const;

const FIELD = {
  driverId: 'e.g. DRV-1002',
  contact: 'e.g. 0917 123 4567',
  license: 'e.g. N01-23-456789',
} as const;

type ApiDriver = {
  id_: string;
  driver_id: string;
  contact_number: string | null;
  license_number: string | null;
  archived_at: string | null;
};

type ApiDriverMetrics = {
  id_: string;
  distanceTraveled: number;
  status: string;
};

function isApiCall(method: string, path: string) {
  return (response: Response) =>
    response.request().method() === method && new URL(response.url()).pathname === path;
}

// Waits for the table rather than the skeleton: it renders only after both driver requests finish.
async function openDriverManagement(page: Page) {
  await page.goto('/driver-management');
  await expect(page.getByRole('heading', { name: 'Driver Management' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { name: 'Driver List' })).toBeVisible({ timeout: 30_000 });
}

async function authHeaders(page: Page) {
  await page.goto('/driver-management');
  const token = await page.evaluate(() => localStorage.getItem('access_token'));
  expect(token, 'access_token in localStorage').toBeTruthy();
  return { Authorization: `Bearer ${token}` };
}

async function createDriver(page: Page, headers: Record<string, string>, driverId: string) {
  const res = await page.request.post(`${API}/api/drivers`, {
    headers,
    data: { driver_id: driverId },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()).data as ApiDriver;
}

async function createVehicle(page: Page, headers: Record<string, string>) {
  const res = await page.request.post(`${API}/api/vehicles`, {
    headers,
    data: {
      plate_number: `QA${Date.now().toString().slice(-7)}`,
      year: 2022,
      initial_odometer: 1000,
      expected_kml: 10,
      vehicle_type: 'VAN',
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()).data as { id_: string };
}

// Distance and fuel in the Driver List are all-time totals of the driver's fuel logs.
async function addFuelLog(
  page: Page,
  headers: Record<string, string>,
  vehicleId: string,
  driverId: string,
  log: { km: number; liters: number },
) {
  const res = await page.request.post(`${API}/api/fuel_logs`, {
    headers,
    data: {
      vehicle_id_: vehicleId,
      driver_id_: driverId,
      odometer_reading: 1000 + log.km,
      liters_added: log.liters,
      price_per_liter: 60,
      distance_traveled: log.km,
      // Dated in the past so this week's dashboard and report figures stay as seeded.
      log_date: '2020-01-06T10:00:00.000Z',
      notes: 'QA e2e driver management',
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
}

function column(page: Page, n: number) {
  return page.locator(`table tbody tr td:nth-child(${n})`);
}

function rowFor(page: Page, driverId: string) {
  return page.locator('table tbody tr').filter({ hasText: driverId });
}

// Waits until only matching drivers are listed, so later steps act on the filtered table.
async function search(page: Page, text: string) {
  await page.getByPlaceholder('Search by driver...').fill(text);
  const driverIds = page.locator('table tbody tr:has(td:nth-child(2)) td:nth-child(1)');
  await expect(driverIds.filter({ hasNotText: text })).toHaveCount(0);
}

// At 1280px the Actions column is past the table's right edge, and the row menu closes on any
// scroll. The browser fires the scroll event a frame after the scroll, so a click that has to
// scroll first opens the menu and then that late event shuts it. Bring the button into view and
// let its scroll event fire before clicking.
async function runRowAction(page: Page, driverId: string, action: 'Archive' | 'Unarchive') {
  const trigger = rowFor(page, driverId).getByRole('button', { name: 'More actions' });
  await trigger.scrollIntoViewIfNeeded();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await trigger.click();
  await page.getByRole('button', { name: action, exact: true }).click();
}

test.describe('Driver Management', () => {
  test.setTimeout(60_000);

  test('16-15 shows live driver data in the Driver List', async ({ page }) => {
    const driversResponse = page.waitForResponse(isApiCall('GET', '/api/drivers'));
    const metricsResponse = page.waitForResponse(isApiCall('GET', '/api/drivers/capacity'));
    await openDriverManagement(page);

    const drivers = (await (await driversResponse).json()).data as ApiDriver[];
    const metrics = (await (await metricsResponse).json()).data as ApiDriverMetrics[];
    const active = drivers.filter((d) => !d.archived_at);
    test.skip(active.length === 0, 'Needs an active driver; seed:test adds D-01 to D-05.');

    // The Active tab lists every unarchived driver the API returned, 10 to a page.
    await expect(page.getByText(/Showing \d+-\d+ of \d+/)).toContainText(
      `Showing 1-${Math.min(10, active.length)} of ${active.length}`,
    );

    // Unsorted, the table keeps the API's order, so the first row is the first active driver.
    const first = active[0];
    const firstMetrics = metrics.find((m) => m.id_ === first.id_);
    const firstRow = page.locator('table tbody tr').first();
    await expect(firstRow.locator(`td:nth-child(${COLUMN.driverId})`)).toHaveText(first.driver_id);
    await expect(firstRow.locator(`td:nth-child(${COLUMN.contact})`)).toHaveText(
      first.contact_number || '—',
    );
    await expect(firstRow.locator(`td:nth-child(${COLUMN.license})`)).toHaveText(
      first.license_number || '—',
    );
    await expect(firstRow.locator(`td:nth-child(${COLUMN.distance})`)).toHaveText(
      `${firstMetrics?.distanceTraveled ?? 0} km`,
    );
    await expect(firstRow.locator(`td:nth-child(${COLUMN.status})`)).toHaveText(
      firstMetrics?.status ?? 'INACTIVE',
    );

    // Nothing from the old mock data is left.
    await expect(page.getByText('Mock Driver')).toHaveCount(0);
  });

  test('16-16 saves a new driver so it survives a reload', async ({ page }) => {
    const driverId = `DRV-${Date.now()}`;
    await openDriverManagement(page);

    await page.getByRole('button', { name: 'Add Driver', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Add new driver' })).toBeVisible();
    await page.getByPlaceholder(FIELD.driverId).fill(driverId);
    await page.getByPlaceholder(FIELD.contact).fill('0917 555 0116');
    await page.getByPlaceholder(FIELD.license).fill('N01-16-000016');

    const created = page.waitForResponse(isApiCall('POST', '/api/drivers'));
    await page.getByRole('button', { name: 'Add driver', exact: true }).click();
    expect((await created).ok()).toBe(true);
    await expect(page.getByText('Driver added successfully.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add new driver' })).toBeHidden();

    await openDriverManagement(page);
    await search(page, driverId);
    const row = rowFor(page, driverId);
    await expect(row).toHaveCount(1);
    await expect(row.locator(`td:nth-child(${COLUMN.contact})`)).toHaveText('0917 555 0116');
    await expect(row.locator(`td:nth-child(${COLUMN.license})`)).toHaveText('N01-16-000016');
  });

  test('16-17 archives and restores a driver from the list', async ({ page }) => {
    const headers = await authHeaders(page);
    const driverId = `DRV-${Date.now()}`;
    await createDriver(page, headers, driverId);

    await openDriverManagement(page);
    await search(page, driverId);
    await runRowAction(page, driverId, 'Archive');
    await expect(page.getByText('Driver archived.')).toBeVisible();
    await expect(rowFor(page, driverId)).toHaveCount(0);
    await expect(page.getByText('No drivers found.')).toBeVisible();

    // A fresh load proves the archive was saved.
    await openDriverManagement(page);
    await page.getByRole('button', { name: /^archived$/i }).click();
    await search(page, driverId);
    await expect(rowFor(page, driverId)).toHaveCount(1);
    await expect(page.getByRole('columnheader', { name: 'Archived At' })).toBeVisible();

    await runRowAction(page, driverId, 'Unarchive');
    await expect(page.getByText('Driver unarchived.')).toBeVisible();
    await expect(page.getByText('No archived drivers.')).toBeVisible();

    await openDriverManagement(page);
    await search(page, driverId);
    await expect(rowFor(page, driverId)).toHaveCount(1);
  });

  test('16-18 sorts drivers by distance travelled', async ({ page }) => {
    const headers = await authHeaders(page);
    const prefix = `QA-S${Date.now()}`;
    const vehicle = await createVehicle(page, headers);
    const far = await createDriver(page, headers, `${prefix}-A`);
    const near = await createDriver(page, headers, `${prefix}-B`);
    await createDriver(page, headers, `${prefix}-C`); // no fuel logs, so 0 km
    // 7.5 against 12 catches a text sort, which puts "12" before "7.5".
    await addFuelLog(page, headers, vehicle.id_, far.id_, { km: 12, liters: 1.5 });
    await addFuelLog(page, headers, vehicle.id_, near.id_, { km: 7.5, liters: 1 });

    await openDriverManagement(page);
    await search(page, prefix);
    const distances = column(page, COLUMN.distance);
    await expect(distances).toHaveCount(3);

    const header = page.getByRole('columnheader', { name: 'Distance Travelled' });
    await header.click();
    await expect(distances).toHaveText(['0 km', '7.5 km', '12 km']);
    await header.click();
    await expect(distances).toHaveText(['12 km', '7.5 km', '0 km']);
  });

  test('16-24 filters the driver list by status', async ({ page }) => {
    const headers = await authHeaders(page);
    const prefix = `QA-F${Date.now()}`;
    const vehicle = await createVehicle(page, headers);
    const worked = await createDriver(page, headers, `${prefix}-A`);
    await createDriver(page, headers, `${prefix}-B`); // no work recorded, so Inactive
    await addFuelLog(page, headers, vehicle.id_, worked.id_, { km: 20, liters: 2 });

    await openDriverManagement(page);
    await search(page, prefix);
    await expect(column(page, COLUMN.status)).toHaveText(['ACTIVE', 'INACTIVE']);

    await page.getByRole('button', { name: 'All Statuses', exact: true }).click();
    await page.getByRole('button', { name: 'ACTIVE', exact: true }).click();
    await expect(column(page, COLUMN.driverId)).toHaveText([`${prefix}-A`]);
    expect(await column(page, COLUMN.status).allTextContents()).toEqual(['ACTIVE']);

    // The filter button now shows the chosen status.
    await page.getByRole('button', { name: 'ACTIVE', exact: true }).click();
    await page.getByRole('button', { name: 'INACTIVE', exact: true }).click();
    await expect(column(page, COLUMN.driverId)).toHaveText([`${prefix}-B`]);
    expect(await column(page, COLUMN.status).allTextContents()).toEqual(['INACTIVE']);
  });
});
