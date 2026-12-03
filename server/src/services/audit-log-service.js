import prisma from "../lib/prisma.js";

const IGNORED = new Set(["id_", "created_at", "updated_at", "createdAt"]);

const OBJECT_TYPE = {
    vehicle: "Vehicle",
    agent_profile: "Driver",
    trip: "Trip",
    order: "Order",
    route: "Route",
    stop: "Stop",
    fuel_log: "Fuel Log",
    manager: "Manager",
    vehicle_make: "Vehicle Make",
    vehicle_model: "Vehicle Model",
};

// Field names as the UI calls them; anything missing falls back to humanize()
const FIELD_LABEL = {
    driver_id_: "Assigned Driver",
    vehicle_id_: "Assigned Vehicle",
    route_id_: "Route",
    make_id_: "Make",
    model_id_: "Model",
    plate_number: "Plate Number",
    scheduled_date: "Scheduled Date",
};

// uuid foreign key -> [table it points to, readable column in that table]
const REFERENCES = {
    driver_id_: ["agent_profile", "driver_id"],
    vehicle_id_: ["vehicle", "plate_number"],
    route_id_: ["route", "name"],
    make_id_: ["vehicle_make", "name"],
    model_id_: ["vehicle_model", "name"],
};

// The readable "ID" of the record being audited, by table
const LABEL = {
    vehicle: (r) => r.plate_number,
    agent_profile: (r) => r.driver_id,
    order: (r) => r.order_id,
    manager: (r) => r.email,
    route: (r) => r.name,
    stop: (r) => r.name,
    vehicle_make: (r) => r.name,
    vehicle_model: (r) => r.name,
    // Trips and fuel logs have no code of their own, so build one from what they point to
    trip: (r, refs) =>
        [
            refs.route_id_.get(r.route_id_),
            r.scheduled_date && fmtDate(r.scheduled_date),
        ]
            .filter(Boolean)
            .join(", "),
    fuel_log: (r, refs) =>
        [refs.vehicle_id_.get(r.vehicle_id_), r.log_date && fmtDate(r.log_date)]
            .filter(Boolean)
            .join(", "),
};

const ISO = /^\d{4}-\d{2}-\d{2}T/;
const fmtDate = (v) =>
    new Date(v).toLocaleDateString("en-US", {
        month: "long",
        day: "2-digit",
        year: "numeric",
        timeZone: "Asia/Manila",
    });

function humanize(col) {
    const s = col.replace(/_+$/, "").replace(/_/g, " ");
    return s.charAt(0).toUpperCase() + s.slice(1);
}

// One query per foreign-key column, covering every row at once
async function loadReferences(rows) {
    const refs = {};
    await Promise.all(
        Object.entries(REFERENCES).map(async ([col, [table, field]]) => {
            const uuids = [
                ...new Set(
                    rows
                        .flatMap((r) => [r.old_data?.[col], r.new_data?.[col]])
                        .filter(Boolean),
                ),
            ];
            const found = uuids.length
                ? await prisma[table].findMany({
                      where: { id_: { in: uuids } },
                      select: { id_: true, [field]: true },
                  })
                : [];
            refs[col] = new Map(found.map((f) => [f.id_, f[field]]));
        }),
    );
    return refs;
}

function show(col, value, refs) {
    if (value === null || value === undefined || value === "") return "none";
    if (refs[col]) return refs[col].get(value) ?? "(deleted)";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "string" && ISO.test(value)) return fmtDate(value);
    return String(value);
}

function diff(old_data, new_data, refs) {
    return Object.keys(new_data)
        .filter(
            (k) =>
                !IGNORED.has(k) &&
                JSON.stringify(old_data[k]) !== JSON.stringify(new_data[k]),
        )
        .map((k) => ({
            field: FIELD_LABEL[k] ?? humanize(k),
            old: show(k, old_data[k], refs),
            new: show(k, new_data[k], refs),
        }));
}

function describe({ action, old_data, new_data }, { type, label }, changes) {
    const who = `${type}: ${label}`;
    if (action === "INSERT") return `Created ${who}`;
    if (action === "DELETE") return `Deleted ${who}`;

    // Soft deletes arrive as UPDATEs (routes use camelCase archivedAt)
    const was = old_data.archived_at ?? old_data.archivedAt;
    const now = new_data.archived_at ?? new_data.archivedAt;
    if (!was && now) return `Archived ${who}`;
    if (was && !now) return `Restored ${who}`;
    if (!old_data.deleted_at && new_data.deleted_at) return `Deleted ${who}`;

    if (!changes.length) return `Edited ${who}`;
    return `Edited ${changes.map((c) => `${c.field}: ${c.old} → ${c.new}`).join("; ")}`;
}

export async function getAuditLog(filters = {}) {
    const where = {};
    if (filters.action) where.action = filters.action;
    if (filters.table) where.table_name = filters.table;
    if (filters.actor)
        where.actor_id = filters.actor === "system" ? null : filters.actor;
    if (filters.from || filters.to)
        where.created_at = {
            ...(filters.from && {
                gte: new Date(`${filters.from}T00:00:00+08:00`),
            }),
            ...(filters.to && {
                lte: new Date(`${filters.to}T23:59:59.999+08:00`),
            }),
        };

    const rows = await prisma.audit_log.findMany({
        where,
        orderBy: { created_at: "desc" },
    });
    const refs = await loadReferences(rows);

    const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
    const managers = await prisma.manager.findMany({
        where: { id_: { in: actorIds } },
        select: { id_: true, firstname: true, lastname: true, email: true },
    });
    const managerById = new Map(managers.map((m) => [m.id_, m]));

    return rows.map((r) => {
        const m = managerById.get(r.actor_id);
        const object = {
            type: OBJECT_TYPE[r.table_name] ?? r.table_name,
            label:
                LABEL[r.table_name]?.(r.new_data ?? r.old_data, refs) ||
                "record",
        };
        const changes =
            r.action === "UPDATE" ? diff(r.old_data, r.new_data, refs) : [];

        return {
            ...r,
            id: Number(r.id),
            actor: r.actor_id
                ? {
                      id: r.actor_id,
                      name: m ? `${m.firstname} ${m.lastname}` : "Unknown user",
                      email: m?.email ?? null,
                  }
                : { id: null, name: "System", email: null },
            object,
            changes,
            details: describe(r, object, changes),
        };
    });
}
