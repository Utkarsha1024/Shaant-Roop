"use client";

import { useState } from "react";

const NIMBUSPOST_TRACKING_URL = "https://nimbuspost.com/tracking/";

export default function OrderTrackingCard({
    awbNumber,
}: {
    awbNumber?: string | null;
}) {
    const [copied, setCopied] = useState(false);

    if (!awbNumber) return null;

    async function copyAwb() {
        try {
            await navigator.clipboard.writeText(awbNumber!);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            const el = document.createElement("textarea");
            el.value = awbNumber!;
            document.body.appendChild(el);
            el.select();
            document.execCommand("copy");
            document.body.removeChild(el);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
    }

    return (
        <div
            className="mt-4 rounded-xl px-4 py-3.5 border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            style={{
                background: "#F4FAF3",
                borderColor: "#CDE0C9",
                fontFamily: "var(--font-inter), sans-serif",
            }}
        >
            <div className="min-w-0">
                <p
                    className="text-[10px] uppercase tracking-widest font-semibold"
                    style={{ color: "#2D6B2A", letterSpacing: "0.1em" }}
                >
                    AWB Number
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span
                        className="text-sm font-mono font-semibold break-all"
                        style={{ color: "#0F2B10" }}
                    >
                        {awbNumber}
                    </span>
                    <button
                        type="button"
                        onClick={copyAwb}
                        className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors"
                        style={{
                            background: copied ? "#1E5021" : "#EEF4EC",
                            color: copied ? "white" : "#1E5021",
                            border: "1px solid #CDE0C9",
                        }}
                    >
                        {copied ? "Copied ✓" : "Copy AWB"}
                    </button>
                </div>
            </div>

            <a
                href={NIMBUSPOST_TRACKING_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                    navigator.clipboard?.writeText(awbNumber).catch(() => { });
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
                style={{
                    background: "#1E5021",
                    color: "white",
                }}
            >
                Track on NimbusPost ↗
            </a>
        </div>
    );
}