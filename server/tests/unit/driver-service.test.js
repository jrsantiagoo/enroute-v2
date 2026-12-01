// driver-services, Prisma mocked
// Titles that start with a case number (16-1) implement that case in the STSWENG automation test plan.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/lib/prisma.js", () => ({
    default: {
        agent_profile: {
            findMany: vi.fn(),
            findUnique: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
        },
        trip: { findMany: vi.fn(), groupBy: vi.fn() },
        fuel_log: { findMany: vi.fn() },
        vehicle: { findMany: vi.fn() },
    },
}));

import prisma from "../../src/lib/prisma.js";
import * as driverService from "../../src/services/driver-services.js";

const DRIVER_UUID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
    vi.resetAllMocks();
});

describe("getDrivers", () => {
    // The client splits drivers into Active/Archived tabs, so archived drivers are returned too.
    it("returns all drivers, archived included, ordered by driver_id", async () => {
        const drivers = [{ driver_id: "D-01" }, { driver_id: "D-02", archived_at: new Date() }];
        prisma.agent_profile.findMany.mockResolvedValue(drivers);

        await expect(driverService.getDrivers()).resolves.toEqual(drivers);
        expect(prisma.agent_profile.findMany).toHaveBeenCalledWith({
            orderBy: { driver_id: "asc" },
        });
    });
});

describe("getDriverById archived handling", () => {
    it("treats an archived driver as not found", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ archived_at: new Date() });

        await expect(driverService.getDriverById(DRIVER_UUID)).rejects.toMatchObject({
            statusCode: 404,
        });
    });
});

describe("getDriverById", () => {
    it("returns the driver when found", async () => {
        const driver = { id_: DRIVER_UUID, driver_id: "D-01" };
        prisma.agent_profile.findUnique.mockResolvedValue(driver);

        await expect(driverService.getDriverById(DRIVER_UUID)).resolves.toEqual(driver);
    });

    it("throws a 404 DriverError when missing", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue(null);

        await expect(driverService.getDriverById(DRIVER_UUID)).rejects.toMatchObject({
            message: "Driver not found",
            statusCode: 404,
        });
    });
});

describe("createDriver", () => {
    it("16-4 creates with only whitelisted, trimmed fields", async () => {
        prisma.agent_profile.create.mockResolvedValue({ driver_id: "D-01" });

        await driverService.createDriver({
            driver_id: "  D-01 ",
            id_: "hacked",
            contact_number: "0917",
        });

        expect(prisma.agent_profile.create).toHaveBeenCalledWith({
            data: { driver_id: "D-01", contact_number: "0917" },
        });
    });

    it("maps a unique violation to a 409 DriverError", async () => {
        prisma.agent_profile.create.mockRejectedValue({ code: "P2002" });

        await expect(driverService.createDriver({ driver_id: "D-01" })).rejects.toMatchObject({
            statusCode: 409,
        });
    });
});

describe("updateDriver", () => {
    it("updates the existing driver", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ id_: DRIVER_UUID });
        prisma.agent_profile.update.mockResolvedValue({ license_number: "L-1" });

        await driverService.updateDriver(DRIVER_UUID, { license_number: "L-1" });

        expect(prisma.agent_profile.update).toHaveBeenCalledWith({
            where: { id_: DRIVER_UUID },
            data: { license_number: "L-1" },
        });
    });

    it("throws a 404 DriverError and skips the write when missing", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue(null);

        await expect(
            driverService.updateDriver(DRIVER_UUID, { license_number: "L-1" }),
        ).rejects.toMatchObject({ statusCode: 404 });
        expect(prisma.agent_profile.update).not.toHaveBeenCalled();
    });
});

describe("archiveDriver", () => {
    it("16-8 sets only archived_at so vehicles are untouched", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ id_: DRIVER_UUID, archived_at: null });
        prisma.agent_profile.update.mockResolvedValue({});

        await driverService.archiveDriver(DRIVER_UUID);

        const call = prisma.agent_profile.update.mock.calls[0][0];
        expect(call.where).toEqual({ id_: DRIVER_UUID });
        expect(Object.keys(call.data)).toEqual(["archived_at"]);
        expect(call.data.archived_at).toBeInstanceOf(Date);
    });

    it("404s for an already archived driver", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ archived_at: new Date() });

        await expect(driverService.archiveDriver(DRIVER_UUID)).rejects.toMatchObject({
            statusCode: 404,
        });
    });
});

describe("unarchiveDriver", () => {
    it("clears archived_at on an archived driver", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ archived_at: new Date() });
        prisma.agent_profile.update.mockResolvedValue({});

        await driverService.unarchiveDriver(DRIVER_UUID);

        expect(prisma.agent_profile.update).toHaveBeenCalledWith({
            where: { id_: DRIVER_UUID },
            data: { archived_at: null },
        });
    });
});

describe("assertDriverAssignable", () => {
    function mockWork({ trips = [], fuelLogs = [] }) {
        prisma.agent_profile.findUnique.mockResolvedValue({ id_: DRIVER_UUID, archived_at: null });
        prisma.agent_profile.findMany.mockResolvedValue([{ id_: DRIVER_UUID, driver_id: "D-01" }]);
        prisma.trip.findMany.mockResolvedValue(trips);
        prisma.fuel_log.findMany.mockResolvedValue(fuelLogs);
    }

    it("16-10 rejects an archived driver", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ id_: DRIVER_UUID, archived_at: new Date() });

        await expect(driverService.assertDriverAssignable(DRIVER_UUID)).rejects.toMatchObject({
            statusCode: 404,
            message: "Driver not found",
        });
    });

    it("16-22 lets a brand-new driver with no trips or fuel logs receive a first trip", async () => {
        mockWork({});

        await expect(driverService.assertDriverAssignable(DRIVER_UUID)).resolves.toBeUndefined();
    });

    it("16-11 allows a driver with scheduled trip hours", async () => {
        mockWork({ trips: [{ driver_id_: DRIVER_UUID, route: { totalDurationMinutes: 60 } }] });

        await expect(driverService.assertDriverAssignable(DRIVER_UUID)).resolves.toBeUndefined();
    });
});

describe("getDriverCapacity status", () => {
    async function statusFor(trips) {
        prisma.agent_profile.findMany.mockResolvedValue([{ id_: DRIVER_UUID, driver_id: "D-01" }]);
        prisma.trip.findMany.mockResolvedValue(trips);
        prisma.fuel_log.findMany.mockResolvedValue([]);
        const [row] = await driverService.getDriverCapacity();
        return row.status;
    }

    it("16-20 marks some work under 8 hours as ACTIVE", async () => {
        expect(await statusFor([{ driver_id_: DRIVER_UUID, route: { totalDurationMinutes: 120 } }])).toBe("ACTIVE");
    });

    it("16-21 marks no trips or fuel logs as INACTIVE", async () => {
        expect(await statusFor([])).toBe("INACTIVE");
    });

    it("16-19 marks 8+ hours as FULLY UTILIZED", async () => {
        prisma.agent_profile.findMany.mockResolvedValue([{ id_: DRIVER_UUID, driver_id: "D-01" }]);
        prisma.trip.findMany.mockResolvedValue([
            { driver_id_: DRIVER_UUID, route: { totalDurationMinutes: 480 } },
        ]);
        prisma.fuel_log.findMany.mockResolvedValue([]);

        const [row] = await driverService.getDriverCapacity();

        expect(row.status).toBe("FULLY UTILIZED");
    });
});

describe("getDriverCapacity for one driver", () => {
    // assertDriverAssignable reads the first row, so an unscoped query would check the wrong driver.
    it("scopes every query to the given driver", async () => {
        prisma.agent_profile.findMany.mockResolvedValue([]);
        prisma.trip.findMany.mockResolvedValue([]);
        prisma.fuel_log.findMany.mockResolvedValue([]);

        await driverService.getDriverCapacity(DRIVER_UUID);

        expect(prisma.agent_profile.findMany).toHaveBeenCalledWith({
            where: { id_: DRIVER_UUID },
            orderBy: { driver_id: "asc" },
        });
        expect(prisma.trip.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: expect.objectContaining({ driver_id_: DRIVER_UUID }) }),
        );
        expect(prisma.fuel_log.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: expect.objectContaining({ driver_id_: DRIVER_UUID }) }),
        );
    });
});

describe("getTopVehicles", () => {
    it("ranks the driver's vehicles by trip count in the database and adds plate and type", async () => {
        prisma.trip.groupBy.mockResolvedValue([
            { vehicle_id_: "v-2", _count: { vehicle_id_: 5 } },
            { vehicle_id_: "v-1", _count: { vehicle_id_: 2 } },
        ]);
        prisma.vehicle.findMany.mockResolvedValue([
            { id_: "v-1", plate_number: "ABC 123", vehicle_type: "VAN" },
            { id_: "v-2", plate_number: "XYZ 789", vehicle_type: "TRUCK" },
        ]);

        await expect(driverService.getTopVehicles(DRIVER_UUID)).resolves.toEqual([
            { vehicleId: "v-2", plateNumber: "XYZ 789", vehicleType: "TRUCK", tripCount: 5 },
            { vehicleId: "v-1", plateNumber: "ABC 123", vehicleType: "VAN", tripCount: 2 },
        ]);
        expect(prisma.trip.groupBy).toHaveBeenCalledWith(
            expect.objectContaining({
                by: ["vehicle_id_"],
                where: { driver_id_: DRIVER_UUID, deleted_at: null, vehicle_id_: { not: null } },
                take: 3,
            }),
        );
    });

    it("returns an empty list without a vehicle lookup when the driver has no trips", async () => {
        prisma.trip.groupBy.mockResolvedValue([]);

        await expect(driverService.getTopVehicles(DRIVER_UUID)).resolves.toEqual([]);
        expect(prisma.vehicle.findMany).not.toHaveBeenCalled();
    });
});

describe("getDriverDetails", () => {
    it("16-14 returns the driver record with metrics and top vehicle usage", async () => {
        const driver = { id_: DRIVER_UUID, driver_id: "D-01", archived_at: null };
        prisma.agent_profile.findUnique.mockResolvedValue(driver);
        prisma.agent_profile.findMany.mockResolvedValue([driver]);
        prisma.fuel_log.findMany.mockResolvedValue([
            { driver_id_: DRIVER_UUID, liters_added: 10, distance_traveled: 40 },
        ]);
        prisma.trip.findMany.mockResolvedValue([
            { driver_id_: DRIVER_UUID, route: { totalDurationMinutes: 120 } },
        ]);
        prisma.trip.groupBy.mockResolvedValue([{ vehicle_id_: "v-1", _count: { vehicle_id_: 1 } }]);
        prisma.vehicle.findMany.mockResolvedValue([
            { id_: "v-1", plate_number: "ABC 123", vehicle_type: "VAN" },
        ]);

        await expect(driverService.getDriverDetails(DRIVER_UUID)).resolves.toEqual({
            ...driver,
            metrics: { activeHours: 2, fuelConsumed: 10, distanceTraveled: 40, status: "ACTIVE" },
            topVehicles: [{ vehicleId: "v-1", plateNumber: "ABC 123", vehicleType: "VAN", tripCount: 1 }],
        });
    });

    it("404s for an archived driver before running any metric query", async () => {
        prisma.agent_profile.findUnique.mockResolvedValue({ id_: DRIVER_UUID, archived_at: new Date() });

        await expect(driverService.getDriverDetails(DRIVER_UUID)).rejects.toMatchObject({ statusCode: 404 });
        expect(prisma.trip.groupBy).not.toHaveBeenCalled();
    });
});
