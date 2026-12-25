"use client";
/* Payment reminder sent from the user's own phone: WhatsApp or the SMS app opens with the
   customer's number and the message filled in – the user presses send there. Nothing is sent by
   the app itself; the Activity log notes that the reminder was opened. */
import { useState } from "react";
import { MessageCircle, MessageSquare } from "lucide-react";
import { useDB, useStore } from "@/lib/store";
import type { AccountView } from "@/lib/selectors";
import { money, phone } from "@/lib/utils";
import { Button, Modal, toast } from "@/components/ui";

/** Indian mobile → international digits for wa.me / sms: (9840012345 → 919840012345). */
const intl = (mobile: string) => { const d = mobile.replace(/\D/g, "").slice(-10); return d.length === 10 ? `91${d}` : ""; };

export function reminderText(a: AccountView, company: { name: string; phone: string }) {
  const first = a.customer.name.split(" ")[0];
  return `Dear ${first}, your EMI of ${money(a.overdueAmt)} for account ${a.id} (${a.product.name}) is overdue by ${a.daysOverdue} day${a.daysOverdue === 1 ? "" : "s"}. Please pay at the earliest. – ${company.name}, ${company.phone}`;
}

export function ReminderModal({ account: a, onClose }: { account: AccountView | null; onClose: () => void }) {
  const db = useDB();
  const noteReminder = useStore((s) => s.noteReminder);
  const [text, setText] = useState("");
  const [forId, setForId] = useState("");
  if (a && forId !== a.id) { setForId(a.id); setText(reminderText(a, db.settings.company)); }
  const num = a ? intl(a.customer.mobile) : "";

  const open = (channel: "WhatsApp" | "SMS") => {
    if (!a || !num || !text.trim()) return;
    const body = encodeURIComponent(text.trim());
    noteReminder(a.id, channel, `${a.customer.name} (${a.customer.mobile})`);
    if (channel === "WhatsApp") window.open(`https://wa.me/${num}?text=${body}`, "_blank", "noopener");
    else window.location.href = `sms:+${num}?body=${body}`;
    toast.success(`${channel} opened for ${a.customer.name} – press send in ${channel === "WhatsApp" ? "WhatsApp" : "your messages app"}.`);
    onClose();
  };

  return (
    <Modal open={!!a} onClose={onClose} title="Send payment reminder" size="md"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant="secondary" icon={<MessageSquare size={16} />} disabled={!num || !text.trim()} onClick={() => open("SMS")}>SMS</Button>
        <Button icon={<MessageCircle size={16} />} disabled={!num || !text.trim()} onClick={() => open("WhatsApp")} className="!bg-emerald-600 hover:!bg-emerald-700">WhatsApp</Button>
      </>}>
      {a && (
        <div className="space-y-3 text-sm">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="font-medium">{a.customer.name} · {phone(a.customer.mobile)}</div>
            <div className="text-xs text-slate-500">{a.id} · <span className="text-red-600">{money(a.overdueAmt)} overdue · {a.daysOverdue} days</span></div>
          </div>
          {!num && <div className="text-xs text-red-600">This customer&apos;s mobile number is not valid – correct it on the customer profile first.</div>}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Message (you can edit it)</span>
            <textarea className="input min-h-[120px]" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <p className="text-xs text-slate-500">WhatsApp or your phone&apos;s messages app opens with this message ready – press <b>send</b> there. The reminder is noted in the Activity log.</p>
        </div>
      )}
    </Modal>
  );
}
