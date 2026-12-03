"use client";

import { useState } from "react";
import {
    Bike,
    Car,
    Clock,
    MapPin,
    Route as RouteIcon,
    Ruler,
    TrendingUp,
    Zap,
} from "lucide-react";
import { SuggestedRoute, Stop } from "@/lib/types/schema";
import { generateSuggestedRoutes } from "@/lib/routing/vehicleLogic";
import {
    formatDistance,
    formatDuration,
    formatWeek,
    getUpcomingWeekKeys,
} from "@/lib/routing/formatters";
import { useTheme } from "@/lib/theme-context";
import { DARK } from "./routeTheme";

interface SuggestRoutesModalProps {
    onClose: () => void;
    onApply: (route: SuggestedRoute) => void;
    currentStops: Stop[];
}

export default function SuggestRoutesModal({
    onClose,
    onApply,
    currentStops,
}: SuggestRoutesModalProps) {
    const { theme } = useTheme();
    const dark = theme === "dark";
    const [weekOptions] = useState(() => getUpcomingWeekKeys(5));
    const [selectedWeek, setSelectedWeek] = useState<string>(weekOptions[0]);
    const [isLoading, setIsLoading] = useState(false);
    const [suggestions, setSuggestions] = useState<SuggestedRoute[]>([]);
    const [hasGenerated, setHasGenerated] = useState(false);

    async function handleGenerate() {
        setIsLoading(true);
        setSuggestions([]);
        const results = await generateSuggestedRoutes(
            selectedWeek,
            currentStops,
        );
        setSuggestions(results);
        setIsLoading(false);
        setHasGenerated(true);
    }

    function handleWeekChange(week: string) {
        setSelectedWeek(week);
        setHasGenerated(false);
        setSuggestions([]);
    }

    return (
        /* Backdrop */
        <div
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 99998,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(0,0,0,0.4)",
            }}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            {/* Dialog Container */}
            <div
                style={{
                    background: dark ? DARK.panelBg : "#fff",
                    borderRadius: "8px",
                    width: "520px",
                    maxWidth: "92vw",
                    maxHeight: "88vh",
                    display: "flex",
                    flexDirection: "column",
                    border: dark ? `1px solid ${DARK.panelBorder}` : "none",
                    boxShadow: "0 20px 60px rgba(0,0,0,0.45)",
                }}
            >
                {/* Header */}
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        padding: "16px 20px",
                        borderBottom: `1px solid ${dark ? DARK.panelBorder : "#e5e7eb"}`,
                    }}
                >
                    <div>
                        <h2
                            style={{
                                margin: 0,
                                fontSize: "16px",
                                fontWeight: 700,
                                color: dark ? DARK.text : "#111827",
                            }}
                        >
                            Suggest Routes
                        </h2>
                        <p
                            style={{
                                margin: "3px 0 0",
                                fontSize: "12px",
                                color: dark ? DARK.textMuted : "#6b7280",
                            }}
                        >
                            Automated delivery route planning
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        style={{
                            background: "none",
                            border: "none",
                            fontSize: "20px",
                            cursor: "pointer",
                            color: dark ? DARK.textMuted : "#6b7280",
                            lineHeight: 1,
                            padding: "0 4px",
                        }}
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                {/* Controls */}
                <div
                    style={{
                        padding: "16px 20px",
                        borderBottom: `1px solid ${dark ? DARK.panelBorder : "#e5e7eb"}`,
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            gap: "12px",
                            alignItems: "flex-end",
                        }}
                    >
                        <div style={{ flex: 1 }}>
                            <label
                                style={{
                                    display: "block",
                                    fontSize: "12px",
                                    fontWeight: 600,
                                    color: dark ? DARK.text : "#374151",
                                    marginBottom: "6px",
                                }}
                            >
                                Delivery Week
                            </label>
                            <select
                                value={selectedWeek}
                                onChange={(e) =>
                                    handleWeekChange(e.target.value)
                                }
                                style={{
                                    width: "100%",
                                    padding: "8px 10px",
                                    border: `1px solid ${dark ? DARK.panelBorder : "#d1d5db"}`,
                                    borderRadius: "4px",
                                    fontSize: "13px",
                                    color: dark ? DARK.text : "#111827",
                                    background: dark ? DARK.elevatedBg : "#fff",
                                }}
                            >
                                {weekOptions.map((week) => (
                                    <option key={week} value={week}>
                                        {formatWeek(week)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <button
                            onClick={handleGenerate}
                            disabled={isLoading}
                            style={{
                                padding: "8px 22px",
                                background: isLoading
                                    ? dark
                                        ? "#1e293b"
                                        : "#9ca3af"
                                    : dark
                                      ? DARK.btnBg
                                      : "#374151",
                                color: dark ? DARK.btnText : "#fff",
                                border: dark
                                    ? `1px solid ${DARK.btnBorder}`
                                    : "none",
                                borderRadius: "4px",
                                fontSize: "13px",
                                fontWeight: 500,
                                cursor: isLoading ? "not-allowed" : "pointer",
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                            }}
                        >
                            {isLoading ? "Generating…" : "Generate"}
                        </button>
                    </div>
                </div>

                {/* Results area */}
                <div
                    style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}
                >
                    {/* Loading */}
                    {isLoading && (
                        <div
                            style={{
                                textAlign: "center",
                                padding: "48px 0",
                                color: dark ? DARK.textMuted : "#6b7280",
                                fontSize: "13px",
                            }}
                        >
                            <div
                                style={{
                                    fontSize: "28px",
                                    marginBottom: "10px",
                                    animation: "spin 1s linear infinite",
                                }}
                            >
                                ⟳
                            </div>
                            <div>Generating route suggestions…</div>
                            <div
                                style={{
                                    fontSize: "12px",
                                    color: dark ? DARK.textMuted : "#9ca3af",
                                    marginTop: "4px",
                                }}
                            >
                                Computing routes for your stops via OSRM
                            </div>
                        </div>
                    )}

                    {/* Empty state */}
                    {!isLoading && hasGenerated && suggestions.length === 0 && (
                        <div
                            style={{
                                textAlign: "center",
                                padding: "48px 0",
                                color: dark ? DARK.textMuted : "#9ca3af",
                                fontSize: "13px",
                            }}
                        >
                            No routes available for this week&apos;s vehicle
                            configuration.
                        </div>
                    )}

                    {/* Prompt */}
                    {!isLoading && !hasGenerated && (
                        <div
                            style={{
                                textAlign: "center",
                                padding: "48px 0",
                                color: dark ? DARK.textMuted : "#9ca3af",
                                fontSize: "13px",
                            }}
                        >
                            Select a delivery week and click{" "}
                            <strong
                                style={{
                                    color: dark ? DARK.textMuted : "#6b7280",
                                }}
                            >
                                Generate
                            </strong>{" "}
                            to see suggested routes.
                        </div>
                    )}

                    {/* Route cards */}
                    {!isLoading &&
                        suggestions.map((route) => {
                            const isMoto = route.vehicleType === "motorcycle";
                            const isFastest =
                                route.optimizationType === "fastest";

                            return (
                                <div
                                    key={route.id}
                                    style={{
                                        border: `1px solid ${dark ? DARK.panelBorder : "#e5e7eb"}`,
                                        borderRadius: "6px",
                                        padding: "14px",
                                        marginBottom: "10px",
                                    }}
                                >
                                    {/* Stats (Above Title: Distance, Stops, Time) */}
                                    <div className="flex items-center gap-3 text-xs text-muted-foreground mb-1.5">
                                        <span className="inline-flex items-center gap-1 font-medium">
                                            <RouteIcon
                                                size={13}
                                                className="shrink-0 text-muted-foreground"
                                            />
                                            {formatDistance(
                                                route.totalDistanceKm,
                                            )}
                                        </span>
                                        <span>·</span>
                                        <span className="inline-flex items-center gap-1 font-medium">
                                            <MapPin
                                                size={13}
                                                className="shrink-0 text-muted-foreground"
                                            />
                                            {route.stops.length} stops
                                        </span>
                                        <span>·</span>
                                        <span className="inline-flex items-center gap-1 font-medium">
                                            <Clock
                                                size={13}
                                                className="shrink-0 text-muted-foreground"
                                            />
                                            {formatDuration(
                                                route.totalDurationMinutes,
                                            )}
                                        </span>
                                    </div>

                                    {/* Card header: Name, Description & Original Apply Button */}
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "flex-start",
                                            marginBottom: "8px",
                                        }}
                                    >
                                        <div>
                                            <div
                                                style={{
                                                    fontSize: "14px",
                                                    fontWeight: 700,
                                                    color: dark
                                                        ? DARK.text
                                                        : "#111827",
                                                }}
                                            >
                                                {route.name}
                                            </div>
                                            {route.description && (
                                                <div
                                                    style={{
                                                        fontSize: "12px",
                                                        color: dark
                                                            ? DARK.textMuted
                                                            : "#6b7280",
                                                        marginTop: "2px",
                                                    }}
                                                >
                                                    {route.description}
                                                </div>
                                            )}
                                        </div>

                                        <button
                                            onClick={() => {
                                                onApply(route);
                                                onClose();
                                            }}
                                            style={{
                                                padding: "5px 16px",
                                                background: dark
                                                    ? DARK.btnBg
                                                    : "#374151",
                                                color: dark
                                                    ? DARK.btnText
                                                    : "#fff",
                                                border: dark
                                                    ? `1px solid ${DARK.btnBorder}`
                                                    : "none",
                                                borderRadius: "4px",
                                                fontSize: "12px",
                                                fontWeight: 500,
                                                cursor: "pointer",
                                                flexShrink: 0,
                                                marginLeft: "12px",
                                            }}
                                        >
                                            Apply
                                        </button>
                                    </div>

                                    {/* Badges */}
                                    <div className="flex items-center gap-2 flex-wrap mb-3">
                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-card-border bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                                            {isMoto ? (
                                                <Bike
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                            ) : (
                                                <Car
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                            )}
                                            {isMoto ? "Motorcycle" : "Car"}
                                        </span>

                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-card-border bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                                            {isFastest ? (
                                                <Zap
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                            ) : (
                                                <Ruler
                                                    size={13}
                                                    className="text-muted-foreground shrink-0"
                                                />
                                            )}
                                            {isFastest ? "Fastest" : "Shortest"}
                                        </span>
                                    </div>

                                    {/* Historical insight callout */}
                                    {route.historicalInsight && (
                                        <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/90 dark:border-blue-800/60 dark:bg-blue-950/50 p-2.5 mb-3 text-xs">
                                            <TrendingUp
                                                size={15}
                                                className="text-primary-foreground shrink-0 mt-0.5"
                                            />
                                            <div className="min-w-0 flex-1">
                                                <div className="font-medium text-foreground italic">
                                                    {route.historicalInsight}
                                                </div>
                                                {(route.previousAverageDistance !==
                                                    undefined ||
                                                    route.previousAverageDuration !==
                                                        undefined ||
                                                    route.successfulTripCount !==
                                                        undefined) && (
                                                    <div className="text-[11px] text-muted-foreground mt-1">
                                                        {"Past avg: "}
                                                        {[
                                                            route.previousAverageDistance !==
                                                            undefined
                                                                ? formatDistance(
                                                                      route.previousAverageDistance,
                                                                  )
                                                                : null,
                                                            route.previousAverageDuration !==
                                                            undefined
                                                                ? formatDuration(
                                                                      route.previousAverageDuration,
                                                                  )
                                                                : null,
                                                            route.successfulTripCount !==
                                                            undefined
                                                                ? `${route.successfulTripCount} trips`
                                                                : null,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(" · ")}
                                                        {route.historicalPeriod
                                                            ? ` (${route.historicalPeriod})`
                                                            : ""}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {/* Stop list preview */}
                                    <div
                                        style={{
                                            fontSize: "12px",
                                            color: dark ? DARK.text : "#374151",
                                        }}
                                    >
                                        {route.stops.map((stop, i) => (
                                            <div
                                                key={stop.id_}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: "6px",
                                                    padding: "2px 0",
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        width: "16px",
                                                        height: "16px",
                                                        borderRadius: "50%",
                                                        flexShrink: 0,
                                                        background:
                                                            i === 0
                                                                ? "#22c55e"
                                                                : i ===
                                                                    route.stops
                                                                          .length -
                                                                        1
                                                                  ? "#ef4444"
                                                                  : "#3b82f6",
                                                        color: "#fff",
                                                        fontSize: "9px",
                                                        fontWeight: 700,
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent:
                                                            "center",
                                                    }}
                                                >
                                                    {i === 0
                                                        ? "S"
                                                        : i ===
                                                            route.stops
                                                                  .length -
                                                              1
                                                          ? "E"
                                                          : i}
                                                </div>
                                                <span>{stop.name}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                </div>

                {/* Footer note */}
                <div
                    style={{
                        padding: "10px 20px",
                        borderTop: `1px solid ${dark ? DARK.panelBorder : "#e5e7eb"}`,
                        background: dark ? DARK.toolbarBg : "#f9fafb",
                        borderRadius: "0 0 8px 8px",
                    }}
                >
                    <p
                        style={{
                            margin: 0,
                            fontSize: "11px",
                            color: dark ? DARK.textMuted : "#9ca3af",
                            lineHeight: 1.5,
                        }}
                    >
                        Traffic-aware routing is planned for a future release
                        (Mapbox / HERE API). Vehicle rules: motorcycles ≤ 3
                        stops · cars ≥ 4 stops.
                    </p>
                </div>
            </div>
        </div>
    );
}