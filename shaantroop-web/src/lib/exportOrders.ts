export type ExportOrderStatus =
    | "PROCESSING"
    | "SHIPPED"
    | "OUT_FOR_DELIVERY"
    | "DELIVERED"
    | "DELIVERY_FAILED"
    | "CANCELLED";

export interface ExportOrderItem {
    id: number;
    productId: number;
    productName: string;
    productImageUrl: string | null;
    quantity: number;
    unitPrice: number;
}

export interface ExportOrder {
    id: number;
    contactName: string | null;
    contactEmail: string;
    contactPhone: string | null;
    shippingAddress: string | null;
    subTotal: number;
    shippingCost: number;
    totalAmount: number;
    status: ExportOrderStatus;
    createdAt: string;
    updatedAt: string;
    items: ExportOrderItem[];
    awbNumber?: string | null;
}

function formatIST(iso: string): string {
    const utcString = iso.endsWith("Z") ? iso : `${iso}Z`;
    return (
        new Date(utcString)
            .toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
            })
            .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase()) + " IST"
    );
}

function fileDateStamp(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
}

function formatPdfCurrency(amount: number): string {
    // jsPDF's built-in Helvetica cannot render the Unicode ₹ glyph cleanly
    return `Rs. ${new Intl.NumberFormat("en-IN", {
        maximumFractionDigits: 2,
    }).format(amount)}`;
}

/* ─── Excel Export (.xlsx) ───────────────────────────────────────────── */
export async function exportOrdersToExcel(
    orders: ExportOrder[],
    filterLabel = "ALL"
): Promise<void> {
    const XLSX = await import("xlsx");

    // Sheet 1: One row per order
    const summaryRows = orders.map((o) => ({
        "Order ID": `#${o.id}`,
        "Date (IST)": formatIST(o.createdAt),
        Status: o.status,
        "AWB Number": o.awbNumber ?? "",
        "Customer Name": o.contactName ?? "Guest",
        Email: o.contactEmail ?? "",
        Phone: o.contactPhone ?? "",
        "Shipping Address": o.shippingAddress ?? "",
        Items: (o.items ?? [])
            .map((i) => `${i.productName} (x${i.quantity})`)
            .join("; "),
        "Subtotal (INR)": Number(o.subTotal ?? 0),
        "Shipping (INR)": Number(o.shippingCost ?? 0),
        "Total (INR)": Number(o.totalAmount ?? 0),
    }));

    // Sheet 2: Line-item breakdown for packing & inventory
    const itemRows = orders.flatMap((o) =>
        (o.items ?? []).map((item) => ({
            "Order ID": `#${o.id}`,
            "Date (IST)": formatIST(o.createdAt),
            Status: o.status,
            "AWB Number": o.awbNumber ?? "",
            "Customer Name": o.contactName ?? "Guest",
            Product: item.productName,
            Quantity: Number(item.quantity),
            "Unit Price (INR)": Number(item.unitPrice),
            "Line Total (INR)": Number(item.quantity) * Number(item.unitPrice),
        }))
    );

    const wb = XLSX.utils.book_new();

    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet["!cols"] = [
        { wch: 11 }, // Order ID
        { wch: 24 }, // Date
        { wch: 18 }, // Status
        { wch: 22 }, // AWB Number
        { wch: 20 }, // Customer Name
        { wch: 26 }, // Email
        { wch: 15 }, // Phone
        { wch: 36 }, // Shipping Address
        { wch: 40 }, // Items
        { wch: 15 }, // Subtotal
        { wch: 15 }, // Shipping
        { wch: 15 }, // Total
    ];
    XLSX.utils.book_append_sheet(wb, summarySheet, "Orders Summary");

    const itemsSheet = XLSX.utils.json_to_sheet(itemRows);
    itemsSheet["!cols"] = [
        { wch: 11 }, // Order ID
        { wch: 24 }, // Date
        { wch: 18 }, // Status
        { wch: 22 }, // AWB Number
        { wch: 20 }, // Customer Name
        { wch: 30 }, // Product
        { wch: 10 }, // Quantity
        { wch: 16 }, // Unit Price
        { wch: 16 }, // Line Total
    ];
    XLSX.utils.book_append_sheet(wb, itemsSheet, "Order Items");

    const suffix = filterLabel === "ALL" ? "all" : filterLabel.toLowerCase();
    XLSX.writeFile(wb, `shaantroop-orders-${suffix}-${fileDateStamp()}.xlsx`);
}

/* ─── PDF Export (.pdf) ──────────────────────────────────────────────── */
export async function exportOrdersToPDF(
    orders: ExportOrder[],
    filterLabel = "ALL"
): Promise<void> {
    const { default: jsPDF } = await import("jspdf");
    const { default: autoTable } = await import("jspdf-autotable");

    const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
    });

    const pageWidth = doc.internal.pageSize.getWidth();

    // Brand header band
    doc.setFillColor(30, 80, 33); // #1E5021
    doc.rect(0, 0, pageWidth, 24, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Shaant Roop — Orders Report", 14, 11);

    const generatedAt = formatIST(new Date().toISOString());
    const nonCancelledRevenue = orders
        .filter((o) => o.status !== "CANCELLED" && o.status !== "DELIVERY_FAILED")
        .reduce((sum, o) => sum + Number(o.totalAmount ?? 0), 0);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
        `Filter: ${filterLabel === "ALL" ? "All Orders" : filterLabel.replace(/_/g, " ")}   |   Orders: ${orders.length}   |   Active Revenue: ${formatPdfCurrency(nonCancelledRevenue)}`,
        14,
        18
    );
    doc.text(`Generated: ${generatedAt}`, pageWidth - 14, 18, { align: "right" });

    // Orders table
    const tableBody = orders.map((o) => {
        const customerLines = [
            o.contactName || "Guest",
            o.contactPhone || "",
            o.contactEmail || "",
        ]
            .filter(Boolean)
            .join("\n");

        const itemsText =
            o.items && o.items.length > 0
                ? o.items.map((i) => `${i.productName} ×${i.quantity}`).join("\n")
                : "—";

        const statusCell = [
            o.status.replace(/_/g, " "),
            o.awbNumber ? `AWB: ${o.awbNumber}` : "",
        ]
            .filter(Boolean)
            .join("\n");

        return [
            `#${o.id}`,
            formatIST(o.createdAt),
            customerLines,
            o.shippingAddress || "—",
            itemsText,
            statusCell,
            formatPdfCurrency(Number(o.totalAmount ?? 0)),
        ];
    });

    autoTable(doc, {
        startY: 30,
        head: [
            ["Order", "Date (IST)", "Customer", "Shipping Address", "Items", "Status / AWB", "Total"],
        ],
        body: tableBody,
        theme: "grid",
        styles: {
            font: "helvetica",
            fontSize: 8,
            cellPadding: 2.8,
            valign: "top",
            textColor: [15, 43, 16],
            lineColor: [205, 224, 201],
            lineWidth: 0.2,
        },
        headStyles: {
            fillColor: [238, 244, 236], // #EEF4EC
            textColor: [30, 80, 33],
            fontStyle: "bold",
            fontSize: 8.5,
        },
        alternateRowStyles: {
            fillColor: [248, 250, 248],
        },
        columnStyles: {
            0: { cellWidth: 16, fontStyle: "bold" },
            1: { cellWidth: 34 },
            2: { cellWidth: 48 },
            3: { cellWidth: 50 },
            4: { cellWidth: 65 },
            5: { cellWidth: 28, halign: "center", fontStyle: "bold" },
            6: { cellWidth: 28, halign: "right", fontStyle: "bold" },
        },
        margin: { left: 14, right: 14, bottom: 16 },
        didDrawPage: (data) => {
            const pageCount = doc.getNumberOfPages();
            doc.setFontSize(8);
            doc.setTextColor(109, 166, 105);
            doc.text(
                `Page ${data.pageNumber} of ${pageCount}`,
                pageWidth - 14,
                doc.internal.pageSize.getHeight() - 8,
                { align: "right" }
            );
        },
    });

    const suffix = filterLabel === "ALL" ? "all" : filterLabel.toLowerCase();
    doc.save(`shaantroop-orders-${suffix}-${fileDateStamp()}.pdf`);
}