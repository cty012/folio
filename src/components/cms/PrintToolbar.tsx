"use client";
import Link from "next/link";
import { Icon } from "../Icons";
import { useLabels } from "../Labels";

/** Screen-only controls above the print view. */
export default function PrintToolbar({ novelId }: { novelId: string }) {
  const t = useLabels();
  return <div className="print-toolbar">
    <Link className="breadcrumb" href={`/novels/${novelId}/`}><Icon name="back" size={16} />{t.back_contents}</Link>
    <span className="form-hint">{t.print_hint}</span>
    <button className="button primary" onClick={() => window.print()}>{t.print_book}</button>
  </div>;
}
