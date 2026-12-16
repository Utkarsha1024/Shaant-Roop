"use client";

import { useState, useEffect, useCallback } from "react";
import AdminDashboardLayout from "@/components/admin/AdminDashboardLayout";
import { assetUrl } from "@/lib/assetUrl";
import { exportOrdersToExcel, exportOrdersToPDF } from "@/lib/exportOrders";

/* ─── Types ──────────────────────────────────────────────────────────── */
type OrderStatus =
  | "PROCESSING"
  | "SHIPPED"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "DELIVERY_FAILED"
  | "CANCELLED";

interface OrderItemDetail {
  id: number;
  productId: number;
  productName: string;
  productImageUrl: string | null;
  quantity: number;
  unitPrice: number;
}

interface Order {
  id: number;
  contactName: string | null;
  contactEmail: string;
  contactPhone: string | null;
  shippingAddress: string | null;
  subTotal: number;
  shippingCost: number;
  totalAmount: number;
  status: OrderStatus;
  awbNumber?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDetail[];
}

/* ─── Constants ──────────────────────────────────────────────────────── */
const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8085";

const NIMBUSPOST_TRACKING_URL = "https://nimbuspost.com/tracking/";

const STATUS_OPTIONS: OrderStatus[] = [
  "PROCESSING",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "DELIVERY_FAILED",
  "CANCELLED",
];

const STATUS_META: Record<
  OrderStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  PROCESSING: {
    label: "Processing",
    bg: "#FEF4CA",
    text: "#9E7200",
    dot: "#F5B800",
  },
  SHIPPED: {
    label: "Shipped",
    bg: "#CDE0C9",
    text: "#174019",
    dot: "#1E5021",
  },
  OUT_FOR_DELIVERY: {
    label: "Out for Delivery",
    bg: "#E0F2FE",
    text: "#0369A1",
    dot: "#0284C7",
  },
  DELIVERED: {
    label: "Delivered",
    bg: "#EEF4EC",
    text: "#2D6B2A",
    dot: "#458841",
  },
  DELIVERY_FAILED: {
    label: "Failed / RTO",
    bg: "#FFEDD5",
    text: "#C2410C",
    dot: "#EA580C",
  },
  CANCELLED: {
    label: "Cancelled",
    bg: "#FFF0F0",
    text: "#991B1B",
    dot: "#EF4444",
  },
};

/* ─── Helpers ────────────────────────────────────────────────────────── */
function authHeaders(): HeadersInit {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("shaantroop_token")
      : null;
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function formatDate(iso: string) {
  // 1. Force JavaScript to recognize the backend timestamp as UTC
  const utcString = iso.endsWith("Z") ? iso : `${iso}Z`;
  const date = new Date(utcString);

  // 2. Format the output explicitly to Indian Standard Time (IST)
  const formattedDate = date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short", // Adds 'IST'
  });

  // 3. Find 'am' or 'pm' and convert exactly that part to uppercase
  return formattedDate.replace(/\b(am|pm)\b/i, (match) => match.toUpperCase());
}

function formatAmount(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/* ─── Status Badge ───────────────────────────────────────────────────── */
function StatusBadge({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.PROCESSING;
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
      style={{
        background: meta.bg,
        color: meta.text,
        fontFamily: "var(--font-inter), sans-serif",
        letterSpacing: "0.03em",
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ background: meta.dot }}
        aria-hidden="true"
      />
      {meta.label}
    </span>
  );
}

/* ─── Status Dropdown ────────────────────────────────────────────────── */
function StatusDropdown({
  orderId,
  current,
  onUpdate,
}: {
  orderId: number;
  current: OrderStatus;
  onUpdate: (id: number, newStatus: OrderStatus) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value as OrderStatus;
    if (next === current) return;
    setBusy(true);
    try {
      await onUpdate(orderId, next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative">
      <select
        value={current}
        onChange={handleChange}
        disabled={busy}
        aria-label={`Change status for order #${orderId}`}
        className="appearance-none pl-3 pr-7 py-1.5 rounded-lg text-xs font-medium outline-none cursor-pointer transition-all duration-150 disabled:opacity-60 disabled:cursor-wait"
        style={{
          border: "1.5px solid #CDE0C9",
          fontFamily: "var(--font-inter), sans-serif",
          color: "#0F2B10",
          background: "white",
        }}
        onFocus={(e) => {
          e.target.style.borderColor = "#1E5021";
          e.target.style.boxShadow = "0 0 0 3px rgba(30,80,33,0.1)";
        }}
        onBlur={(e) => {
          e.target.style.borderColor = "#CDE0C9";
          e.target.style.boxShadow = "none";
        }}
      >
        {STATUS_OPTIONS.map((s) => (
          <option key={s} value={s}>
            {STATUS_META[s].label}
          </option>
        ))}
      </select>

      {/* Custom chevron */}
      {busy ? (
        <span
          className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-green-300 border-t-green-700 animate-spin"
          aria-hidden="true"
        />
      ) : (
        <svg
          className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 pointer-events-none"
          viewBox="0 0 20 20"
          fill="#2D6B2A"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      )}
    </div>
  );
}

/* ─── Order Row ──────────────────────────────────────────────────────── */
function OrderRow({
  order,
  onStatusUpdate,
  onAwbSave,
  isExpanded,
  onToggle,
}: {
  order: Order;
  onStatusUpdate: (id: number, status: OrderStatus) => Promise<void>;
  onAwbSave: (id: number, awbNumber: string) => Promise<void>;
  isExpanded: boolean;
  onToggle: (id: number) => void;
}) {
  const colSpan = 7;
  const [awbInput, setAwbInput] = useState(order.awbNumber ?? "");
  const [savingAwb, setSavingAwb] = useState(false);

  useEffect(() => {
    setAwbInput(order.awbNumber ?? "");
  }, [order.awbNumber]);

  async function submitAwb(e: React.FormEvent) {
    e.preventDefault();
    setSavingAwb(true);
    try {
      await onAwbSave(order.id, awbInput.trim());
    } finally {
      setSavingAwb(false);
    }
  }

  return (
    <>
      <tr
        className="border-b transition-colors duration-100 hover:bg-[#F8FAF8] cursor-pointer select-none"
        style={{ borderColor: isExpanded ? "transparent" : "#EEF4EC" }}
        onClick={() => onToggle(order.id)}
        aria-expanded={isExpanded}
      >
        {/* Order ID */}
        <td
          className="px-4 py-3 text-sm font-mono font-semibold"
          style={{ color: "#1E5021", fontFamily: "monospace" }}
        >
          #{order.id}
        </td>

        {/* Customer email */}
        <td
          className="px-4 py-3 text-sm max-w-[200px] truncate"
          style={{
            fontFamily: "var(--font-inter), sans-serif",
            color: "#0F2B10",
          }}
          title={order.contactEmail}
        >
          {order.contactEmail || (
            <span style={{ color: "#6DA669", fontStyle: "italic" }}>Guest</span>
          )}
          {order.contactName && (
            <span
              className="block text-xs"
              style={{ color: "#6DA669" }}
            >
              {order.contactName}
            </span>
          )}
        </td>

        {/* Date */}
        <td
          className="hidden sm:table-cell px-4 py-3 text-xs whitespace-nowrap"
          style={{
            fontFamily: "var(--font-inter), sans-serif",
            color: "#2D6B2A",
          }}
        >
          {formatDate(order.createdAt)}
        </td>

        {/* Amount */}
        <td
          className="px-4 py-3 text-sm font-semibold text-right whitespace-nowrap"
          style={{
            fontFamily: "var(--font-inter), sans-serif",
            color: "#0F2B10",
          }}
        >
          {formatAmount(order.totalAmount)}
        </td>

        {/* Status badge */}
        <td className="hidden md:table-cell px-4 py-3">
          <StatusBadge status={order.status} />
        </td>

        {/* Status control — stop propagation so clicking the dropdown doesn't toggle the row */}
        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
          <StatusDropdown
            orderId={order.id}
            current={order.status}
            onUpdate={onStatusUpdate}
          />
        </td>

        {/* Chevron toggle */}
        <td className="px-3 py-3 text-right">
          <svg
            viewBox="0 0 20 20"
            fill="#6DA669"
            className="w-4 h-4 inline-block transition-transform duration-200"
            style={{ transform: isExpanded ? "rotate(180deg)" : "rotate(0deg)" }}
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        </td>
      </tr>

      {/* ── Expandable detail sub-panel ── */}
      {isExpanded && (
        <tr style={{ borderBottom: "2px solid #CDE0C9" }}>
          <td colSpan={colSpan} className="px-0 py-0">
            <div
              className="grid grid-cols-1 md:grid-cols-2 gap-0"
              style={{ background: "#F4FAF3" }}
            >
              {/* Items to Pack */}
              <div className="px-6 py-5 border-r" style={{ borderColor: "#CDE0C9" }}>
                <p
                  className="text-[10px] uppercase tracking-widest font-semibold mb-3"
                  style={{
                    fontFamily: "var(--font-inter), sans-serif",
                    color: "#2D6B2A",
                    letterSpacing: "0.12em",
                  }}
                >
                  📦 Items to Pack
                </p>
                {order.items && order.items.length > 0 ? (
                  <ul className="space-y-2">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.productImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={assetUrl(item.productImageUrl)}
                              alt={item.productName}
                              className="w-8 h-8 rounded-lg object-cover flex-shrink-0"
                            />
                          ) : (
                            <div
                              className="w-8 h-8 rounded-lg flex-shrink-0 flex items-center justify-center"
                              style={{ background: "#CDE0C9" }}
                              aria-hidden="true"
                            >
                              <span className="text-[8px] font-bold" style={{ color: "#1E5021" }}>✦</span>
                            </div>
                          )}
                          <span
                            className="text-sm truncate"
                            style={{
                              fontFamily: "var(--font-inter), sans-serif",
                              color: "#0F2B10",
                            }}
                          >
                            {item.productName}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <span
                            className="text-xs px-2 py-0.5 rounded-full font-semibold"
                            style={{
                              background: "#CDE0C9",
                              color: "#174019",
                              fontFamily: "var(--font-inter), sans-serif",
                            }}
                          >
                            ×{item.quantity}
                          </span>
                          <span
                            className="text-xs font-medium w-16 text-right"
                            style={{
                              fontFamily: "var(--font-inter), sans-serif",
                              color: "#2D6B2A",
                            }}
                          >
                            {formatAmount(item.unitPrice)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs" style={{ color: "#6DA669", fontFamily: "var(--font-inter), sans-serif" }}>No items found.</p>
                )}

                {/* Cost breakdown */}
                <div
                  className="mt-4 pt-3 space-y-1 border-t"
                  style={{ borderColor: "#CDE0C9" }}
                >
                  <div className="flex justify-between text-xs" style={{ fontFamily: "var(--font-inter), sans-serif", color: "#6DA669" }}>
                    <span>Subtotal</span>
                    <span>{formatAmount(order.subTotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs" style={{ fontFamily: "var(--font-inter), sans-serif", color: "#6DA669" }}>
                    <span>Shipping</span>
                    <span>{order.shippingCost === 0 ? "Free" : formatAmount(order.shippingCost)}</span>
                  </div>
                  <div
                    className="flex justify-between text-sm font-semibold pt-1 border-t"
                    style={{ fontFamily: "var(--font-inter), sans-serif", color: "#0F2B10", borderColor: "#CDE0C9" }}
                  >
                    <span>Total</span>
                    <span>{formatAmount(order.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Shipping Info & AWB */}
              <div className="px-6 py-5">
                <p
                  className="text-[10px] uppercase tracking-widest font-semibold mb-3"
                  style={{
                    fontFamily: "var(--font-inter), sans-serif",
                    color: "#2D6B2A",
                    letterSpacing: "0.12em",
                  }}
                >
                  🚚 Shipping Info
                </p>
                <dl className="space-y-2.5">
                  {[
                    { label: "Name", value: order.contactName },
                    { label: "Phone", value: order.contactPhone },
                    { label: "Email", value: order.contactEmail },
                    { label: "Address", value: order.shippingAddress },
                  ].map(({ label, value }) => (
                    <div key={label}>
                      <dt
                        className="text-[10px] uppercase tracking-wider font-semibold"
                        style={{
                          fontFamily: "var(--font-inter), sans-serif",
                          color: "#6DA669",
                          letterSpacing: "0.08em",
                        }}
                      >
                        {label}
                      </dt>
                      <dd
                        className="text-sm mt-0.5"
                        style={{
                          fontFamily: "var(--font-inter), sans-serif",
                          color: value ? "#0F2B10" : "#6DA669",
                          fontStyle: value ? "normal" : "italic",
                        }}
                      >
                        {value ?? "—"}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* ── NimbusPost AWB Form ── */}
                <form
                  onSubmit={submitAwb}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-5 pt-4 border-t space-y-2.5"
                  style={{ borderColor: "#CDE0C9" }}
                >
                  <label
                    htmlFor={`awb-${order.id}`}
                    className="block text-[10px] uppercase tracking-widest font-semibold"
                    style={{
                      fontFamily: "var(--font-inter), sans-serif",
                      color: "#2D6B2A",
                      letterSpacing: "0.12em",
                    }}
                  >
                    NimbusPost AWB Number
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id={`awb-${order.id}`}
                      type="text"
                      value={awbInput}
                      onChange={(e) => setAwbInput(e.target.value)}
                      placeholder="Enter AWB number"
                      className="flex-1 min-w-[180px] px-3 py-2 rounded-lg text-xs font-mono outline-none"
                      style={{
                        border: "1.5px solid #CDE0C9",
                        background: "white",
                        color: "#0F2B10",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={savingAwb}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                      style={{
                        background: "#1E5021",
                        color: "white",
                        fontFamily: "var(--font-inter), sans-serif",
                      }}
                    >
                      {savingAwb ? "Saving..." : "Save AWB"}
                    </button>
                  </div>

                  {order.awbNumber && (
                    <a
                      href={NIMBUSPOST_TRACKING_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        navigator.clipboard?.writeText(order.awbNumber!).catch(() => { });
                      }}
                      className="inline-block text-xs font-medium underline"
                      style={{
                        color: "#1E5021",
                        fontFamily: "var(--font-inter), sans-serif",
                      }}
                    >
                      Track on NimbusPost ↗
                    </a>
                  )}
                </form>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────── */
export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  function toggleExpanded(id: number) {
    setExpandedOrderId((prev) => (prev === id ? null : id));
  }

  /* Fetch all orders */
  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API}/api/admin/orders`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data: Order[] = await res.json();
      setOrders(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load orders"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  /* Show toast for 2.5s */
  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  /* Update order status in-place (optimistic) */
  const handleStatusUpdate = useCallback(
    async (id: number, newStatus: OrderStatus) => {
      const previousStatus = orders.find((o) => o.id === id)?.status;

      // Optimistic update
      setOrders((prev) =>
        prev.map((o) => (o.id === id ? { ...o, status: newStatus } : o))
      );

      try {
        const res = await fetch(`${API}/api/admin/orders/${id}/status`, {
          method: "PUT",
          headers: authHeaders(),
          body: JSON.stringify({ status: newStatus }),
        });
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        showToast(`Order #${id} → ${STATUS_META[newStatus].label}`);
      } catch (err) {
        // Roll back on failure
        if (previousStatus) {
          setOrders((prev) =>
            prev.map((o) =>
              o.id === id ? { ...o, status: previousStatus } : o
            )
          );
        }
        showToast(
          `Failed to update order #${id}: ${err instanceof Error ? err.message : "Unknown error"}`
        );
      }
    },
    [orders]
  );

  /* Save NimbusPost AWB number */
  const handleAwbSave = useCallback(async (id: number, awbNumber: string) => {
    try {
      const res = await fetch(`${API}/api/admin/orders/${id}/awb`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({ awbNumber }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const updated: Order = await res.json();
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
      showToast(
        updated.awbNumber
          ? `AWB saved for Order #${id}`
          : `AWB cleared for Order #${id}`
      );
    } catch (err) {
      showToast(
        `Failed to save AWB: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    }
  }, []);

  /* Summary counts */
  const counts = orders.reduce(
    (acc, o) => {
      acc[o.status] = (acc[o.status] ?? 0) + 1;
      return acc;
    },
    {} as Record<OrderStatus, number>
  );

  const filteredOrders =
    statusFilter === "ALL"
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  async function handleExport(type: "excel" | "pdf") {
    if (filteredOrders.length === 0) return;
    setExporting(type);
    try {
      if (type === "excel") {
        await exportOrdersToExcel(filteredOrders, statusFilter);
        showToast(`Exported ${filteredOrders.length} orders to Excel`);
      } else {
        await exportOrdersToPDF(filteredOrders, statusFilter);
        showToast(`Exported ${filteredOrders.length} orders to PDF`);
      }
    } catch (err) {
      showToast(
        `Export failed: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    } finally {
      setExporting(null);
    }
  }

  return (
    <AdminDashboardLayout title="Orders">
      <div className="space-y-6">

        {/* ── Toast notification ── */}
        {toast && (
          <div
            className="fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl text-sm font-medium shadow-xl transition-all duration-300"
            style={{
              background: "#0F2B10",
              color: "white",
              fontFamily: "var(--font-inter), sans-serif",
              boxShadow: "0 8px 32px rgba(15,43,16,0.35)",
            }}
            role="status"
            aria-live="polite"
          >
            {toast}
          </div>
        )}

        {/* ── Summary cards (click to filter) ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {STATUS_OPTIONS.map((s) => {
            const meta = STATUS_META[s];
            const isActive = statusFilter === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === s ? "ALL" : s))
                }
                className="rounded-xl p-4 border text-left transition-all duration-150 cursor-pointer"
                style={{
                  background: meta.bg,
                  borderColor: isActive ? meta.text : meta.dot + "40",
                  boxShadow: isActive ? `0 0 0 2px ${meta.text}33` : "none",
                }}
              >
                <p
                  className="text-xs font-semibold uppercase tracking-wider mb-1"
                  style={{
                    fontFamily: "var(--font-inter), sans-serif",
                    color: meta.text,
                    letterSpacing: "0.1em",
                  }}
                >
                  {meta.label}
                </p>
                <p
                  className="text-2xl font-bold"
                  style={{
                    fontFamily: "var(--font-cormorant), Georgia, serif",
                    color: meta.text,
                  }}
                >
                  {loading ? "—" : (counts[s] ?? 0)}
                </p>
              </button>
            );
          })}
        </div>

        {/* ── Orders table ── */}
        <section aria-labelledby="orders-table-heading">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <h2
                id="orders-table-heading"
                className="text-xs uppercase tracking-widest font-semibold"
                style={{
                  fontFamily: "var(--font-inter), sans-serif",
                  color: "#2D6B2A",
                  letterSpacing: "0.12em",
                }}
              >
                {statusFilter === "ALL"
                  ? "All Orders"
                  : `${STATUS_META[statusFilter].label} Orders`}
                {!loading && (
                  <span
                    className="ml-2 normal-case font-normal text-[11px]"
                    style={{ color: "#6DA669" }}
                  >
                    ({filteredOrders.length}
                    {statusFilter !== "ALL" ? ` of ${orders.length}` : " total"})
                  </span>
                )}
              </h2>
              {statusFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("ALL")}
                  className="text-[11px] px-2 py-0.5 rounded-full underline cursor-pointer"
                  style={{
                    color: "#1E5021",
                    background: "#EEF4EC",
                    fontFamily: "var(--font-inter), sans-serif",
                  }}
                >
                  Clear filter
                </button>
              )}
            </div>

            {/* ── Export Actions ── */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport("excel")}
                disabled={loading || filteredOrders.length === 0 || exporting !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background: "#EEF4EC",
                  color: "#1E5021",
                  border: "1.5px solid #CDE0C9",
                  fontFamily: "var(--font-inter), sans-serif",
                }}
              >
                {exporting === "excel" ? "Exporting..." : "Download Excel (.xlsx)"}
              </button>

              <button
                type="button"
                onClick={() => handleExport("pdf")}
                disabled={loading || filteredOrders.length === 0 || exporting !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background: "#1E5021",
                  color: "white",
                  fontFamily: "var(--font-inter), sans-serif",
                }}
              >
                {exporting === "pdf" ? "Exporting..." : "Download PDF"}
              </button>
            </div>
          </div>

          {loading ? (
            /* Skeleton */
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="h-14 rounded-xl animate-pulse"
                  style={{ background: "#EEF4EC" }}
                />
              ))}
            </div>
          ) : error ? (
            <div
              className="rounded-xl px-5 py-4 text-sm"
              style={{
                background: "#FEF4CA",
                color: "#9E7200",
                fontFamily: "var(--font-inter), sans-serif",
              }}
              role="alert"
            >
              ⚠ {error}
              <button
                onClick={fetchOrders}
                className="ml-3 underline text-xs"
                style={{ color: "#9E7200" }}
              >
                Retry
              </button>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div
              className="rounded-2xl border border-dashed px-6 py-12 text-center"
              style={{
                borderColor: "#CDE0C9",
                fontFamily: "var(--font-inter), sans-serif",
              }}
            >
              <p className="text-sm" style={{ color: "#6DA669" }}>
                {statusFilter === "ALL"
                  ? "No orders yet. They'll appear here once customers place them."
                  : `No ${STATUS_META[statusFilter].label.toLowerCase()} orders found.`}
              </p>
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden"
              style={{ borderColor: "#CDE0C9" }}
            >
              <div className="overflow-x-auto">
                <table className="w-full" style={{ background: "white" }}>
                  <thead>
                    <tr style={{ borderBottom: "1.5px solid #CDE0C9" }}>
                      {[
                        { label: "Order ID", align: "left" },
                        { label: "Customer", align: "left" },
                        { label: "Date", align: "left", hidden: "sm" },
                        { label: "Amount", align: "right" },
                        { label: "Status", align: "left", hidden: "md" },
                        { label: "Update", align: "right" },
                        { label: "", align: "right" },
                      ].map((col) => (
                        <th
                          key={col.label}
                          scope="col"
                          className={[
                            "px-4 py-3 text-left text-[10px] uppercase tracking-widest font-semibold",
                            col.hidden === "sm" ? "hidden sm:table-cell" : "",
                            col.hidden === "md" ? "hidden md:table-cell" : "",
                            col.align === "right" ? "text-right" : "",
                          ].join(" ")}
                          style={{
                            fontFamily: "var(--font-inter), sans-serif",
                            color: "#2D6B2A",
                            letterSpacing: "0.1em",
                            background: "#EEF4EC",
                          }}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((order) => (
                      <OrderRow
                        key={order.id}
                        order={order}
                        onStatusUpdate={handleStatusUpdate}
                        onAwbSave={handleAwbSave}
                        isExpanded={expandedOrderId === order.id}
                        onToggle={toggleExpanded}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

      </div>
    </AdminDashboardLayout>
  );
}