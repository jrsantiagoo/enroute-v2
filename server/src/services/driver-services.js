import prisma from "../lib/prisma.js";

const PRISMA_UNIQUE_VIOLATION = "P2002";
const FULLY_UTILIZED_HOURS = 8;
const DRIVER_STATUS = {
    INACTIVE: "INACTIVE",
    ACTIVE: "ACTIVE",
    FULLY_UTILIZED: "FULLY UTILIZED",
};

// Whitelist keeps clients from writing internal columns such as id_ or archived_at.
const WRITABLE_DRIVER_FIELDS = [
    "driver_id",
    "contact_number",
    "license_number",
];

// Carries an HTTP status so the controller can respond without inspecting messages.
export class DriverError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.name = "DriverError";
        this.statusCode = statusCode;
    }
}

function pickWritableFields(data) {
    const picked = {};
    for (const field of WRITABLE_DRIVER_FIELDS) {
        if (data[field] !== undefined) {
            picked[field] =
                typeof data[field] === "string"
                    ? data[field].trim()
                    : data[field];
        }
    }
    return picked;
}

// Archived drivers are treated as missing everywhere except the restore path.
async function findDriverOrThrow(id, { includeArchived = false } = {}) {
    const driver = await prisma.agent_profile.findUnique({
        where: { id_: id },
    });
    if (!driver || (driver.archived_at && !includeArchived)) {
        throw new DriverError("Driver not found", 404);
    }
    return driver;
}

// Translates the database uniqueness error here so create and update stay consistent.
async function runDriverWrite(write) {
    try {
        return await write();
    } catch (error) {
        if (error.code === PRISMA_UNIQUE_VIOLATION) {
            throw new DriverError("driver_id already exists", 409);
        }
        throw error;
    }
}

// Status is derived only from recorded work, so it is never set by a manager.
function deriveDriverStatus(activeHours, fuel) {
    if (activeHours >= FULLY_UTILIZED_HOURS)
        return DRIVER_STATUS.FULLY_UTILIZED;
    if (activeHours > 0 || fuel.fuelConsumed > 0 || fuel.distanceTraveled > 0) {
        return DRIVER_STATUS.ACTIVE;
    }
    return DRIVER_STATUS.INACTIVE;
}

// export async function getDrivers(includeArchived = false) {
//     const drivers = await prisma.agent_profile.findMany({
//         where: includeArchived ? {} : { archived_at: null },
//         orderBy: {
//             driver_id: "asc",
//         },
//     });
//     return drivers;
// }

export async function getDrivers() {
    const drivers = await prisma.agent_profile.findMany({
        orderBy: {
            driver_id: "asc",
        },
    });
    return drivers;
}

// Passing a driverId scopes every query to that driver so single-driver checks stay cheap.
// export async function getDriverCapacity(driverId) {
//     const drivers = await prisma.agent_profile.findMany({
//         where: { archived_at: null, ...(driverId && { id_: driverId }) },
//         orderBy: {
//             driver_id: "asc",
//         },
//     });

//     const driverFilter = driverId ?? { not: null };

//     // Aggregate fuel consumed + distance traveled per driver (all-time)
//     const fuelLogs = await prisma.fuel_log.findMany({
//         where: {
//             deleted_at: null,
//             driver_id_: driverFilter,
//         },
//         select: {
//             driver_id_: true,
//             liters_added: true,
//             distance_traveled: true,
//         },
//     });

//     const fuelTotals = {};
//     for (const log of fuelLogs) {
//         if (!fuelTotals[log.driver_id_]) {
//             fuelTotals[log.driver_id_] = {
//                 fuelConsumed: 0,
//                 distanceTraveled: 0,
//             };
//         }
//         fuelTotals[log.driver_id_].fuelConsumed += Number(
//             log.liters_added || 0,
//         );
//         fuelTotals[log.driver_id_].distanceTraveled += Number(
//             log.distance_traveled || 0,
//         );
//     }

//     // Aggregate active hours per driver from scheduled trip durations
//     const trips = await prisma.trip.findMany({
//         where: {
//             driver_id_: driverFilter,
//             deleted_at: null,
//         },
//         select: {
//             driver_id_: true,
//             route: {
//                 select: {
//                     totalDurationMinutes: true,
//                 },
//             },
//         },
//     });

//     const hoursTotals = {};
//     for (const trip of trips) {
//         const minutes = trip.route?.totalDurationMinutes || 0;
//         hoursTotals[trip.driver_id_] =
//             (hoursTotals[trip.driver_id_] || 0) + minutes;
//     }

//     const today = new Date().toISOString().split("T")[0];

//     return drivers.map((driver) => {
//         const fuel = fuelTotals[driver.id_] || {
//             fuelConsumed: 0,
//             distanceTraveled: 0,
//         };
//         const activeHours = (hoursTotals[driver.id_] || 0) / 60;

//         return {
//             id_: driver.id_,
//             driverId: driver.driver_id,
//             date: today,
//             activeHours: Math.round(activeHours * 10) / 10,
//             fuelConsumed: Math.round(fuel.fuelConsumed * 10) / 10,
//             distanceTraveled: Math.round(fuel.distanceTraveled * 10) / 10,
//             status: deriveDriverStatus(activeHours, fuel),
//         };
//     });
// }

// Passing a driverId scopes every query to that driver, which assertDriverAssignable relies on.
export async function getDriverCapacity(driverId) {
    const drivers = await prisma.agent_profile.findMany({
        ...(driverId && { where: { id_: driverId } }),
        orderBy: {
            driver_id: "asc",
        },
    });

    const driverFilter = driverId ?? { not: null };

    // Aggregate fuel consumed + distance traveled per driver (all-time)
    const fuelLogs = await prisma.fuel_log.findMany({
        where: {
            deleted_at: null,
            driver_id_: driverFilter,
        },
        select: {
            driver_id_: true,
            liters_added: true,
            distance_traveled: true,
        },
    });

    const fuelTotals = {};
    for (const log of fuelLogs) {
        if (!fuelTotals[log.driver_id_]) {
            fuelTotals[log.driver_id_] = {
                fuelConsumed: 0,
                distanceTraveled: 0,
            };
        }
        fuelTotals[log.driver_id_].fuelConsumed += Number(
            log.liters_added || 0,
        );
        fuelTotals[log.driver_id_].distanceTraveled += Number(
            log.distance_traveled || 0,
        );
    }

    // Aggregate active hours per driver from scheduled trip durations
    const trips = await prisma.trip.findMany({
        where: {
            driver_id_: driverFilter,
            deleted_at: null,
        },
        select: {
            driver_id_: true,
            route: {
                select: {
                    totalDurationMinutes: true,
                },
            },
        },
    });

    const hoursTotals = {};
    for (const trip of trips) {
        const minutes = trip.route?.totalDurationMinutes || 0;
        hoursTotals[trip.driver_id_] =
            (hoursTotals[trip.driver_id_] || 0) + minutes;
    }

    const today = new Date().toISOString().split("T")[0];

    return drivers.map((driver) => {
        const fuel = fuelTotals[driver.id_] || {
            fuelConsumed: 0,
            distanceTraveled: 0,
        };
        const activeHours = (hoursTotals[driver.id_] || 0) / 60;

        let status = "INACTIVE";
        if (activeHours >= 8) {
            status = "FULLY UTILIZED";
        } else if (
            activeHours > 0 ||
            fuel.fuelConsumed > 0 ||
            fuel.distanceTraveled > 0
        ) {
            status = "ACTIVE";
        }

        return {
            id_: driver.id_,
            driverId: driver.driver_id,
            date: today,
            activeHours: Math.round(activeHours * 10) / 10,
            fuelConsumed: Math.round(fuel.fuelConsumed * 10) / 10,
            distanceTraveled: Math.round(fuel.distanceTraveled * 10) / 10,
            status,
        };
    });
}

// Any driver who has not been archived (left the company) can take a trip, including a brand-new one.
// The work-based status from getDriverCapacity is information for the manager and never blocks assignment:
// "needs work this period to get work" would leave every driver unassignable at the start of each period.
export async function assertDriverAssignable(driverId) {
    await findDriverOrThrow(driverId);
}

export async function getDriverById(id) {
    return findDriverOrThrow(id);
}

const TOP_VEHICLE_LIMIT = 3;

// Counting and ranking happen in the database so only the top rows ever reach the server.
// Archived or deleted vehicles still count because this describes what the driver has actually driven.
export async function getTopVehicles(driverId, limit = TOP_VEHICLE_LIMIT) {
    const usage = await prisma.trip.groupBy({
        by: ["vehicle_id_"],
        where: {
            driver_id_: driverId,
            deleted_at: null,
            vehicle_id_: { not: null },
        },
        _count: { vehicle_id_: true },
        // The id tiebreaker keeps the order stable when two vehicles have the same trip count.
        orderBy: [{ _count: { vehicle_id_: "desc" } }, { vehicle_id_: "asc" }],
        take: limit,
    });
    if (usage.length === 0) return [];

    const vehicles = await prisma.vehicle.findMany({
        where: { id_: { in: usage.map((row) => row.vehicle_id_) } },
        select: { id_: true, plate_number: true, vehicle_type: true },
    });
    const vehicleById = new Map(vehicles.map((vehicle) => [vehicle.id_, vehicle]));

    return usage.map((row) => {
        const vehicle = vehicleById.get(row.vehicle_id_);
        return {
            vehicleId: row.vehicle_id_,
            plateNumber: vehicle?.plate_number ?? null,
            vehicleType: vehicle?.vehicle_type ?? null,
            tripCount: row._count.vehicle_id_,
        };
    });
}

// Kept separate from getDriverById, which other code relies on to return only the driver record.
export async function getDriverDetails(id) {
    const driver = await findDriverOrThrow(id);
    const [[capacity], topVehicles] = await Promise.all([
        getDriverCapacity(id),
        getTopVehicles(id),
    ]);

    return {
        ...driver,
        metrics: {
            activeHours: capacity?.activeHours ?? 0,
            fuelConsumed: capacity?.fuelConsumed ?? 0,
            distanceTraveled: capacity?.distanceTraveled ?? 0,
            status: capacity?.status ?? DRIVER_STATUS.INACTIVE,
        },
        topVehicles,
    };
}

export async function createDriver(data) {
    return runDriverWrite(() =>
        prisma.agent_profile.create({ data: pickWritableFields(data) }),
    );
}

export async function updateDriver(id, data) {
    await findDriverOrThrow(id);

    return runDriverWrite(() =>
        prisma.agent_profile.update({
            where: { id_: id },
            data: pickWritableFields(data),
        }),
    );
}

// Only archived_at is written so the driver's vehicles, trips and fuel logs stay untouched.
export async function archiveDriver(id) {
    await findDriverOrThrow(id);

    return prisma.agent_profile.update({
        where: { id_: id },
        data: { archived_at: new Date() },
    });
}

export async function unarchiveDriver(id) {
    await findDriverOrThrow(id, { includeArchived: true });

    return prisma.agent_profile.update({
        where: { id_: id },
        data: { archived_at: null },
    });
}
