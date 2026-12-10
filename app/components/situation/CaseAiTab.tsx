'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarPlus, Copy, FilePlus2, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { AI_MAX_CHARS } from '@/lib/redact';
import { createShield, restoreText } from '@/lib/anonymizer';
import { askAi, type ShieldInfo } from '@/lib/aiClient';
import { parseMeeting, type MeetingProposal } from '@/lib/aiTasks';
import type { CaseDeadline, CaseEntry } from '@/lib/caseFile';
import AiShieldNote from '../lawyer/AiShieldNote';
import { buildContext, DRAFT_TYPES, type AiTask, type Doc, type DraftType } from '@/lib/caseContext';
import { todayIso } from '@/lib/billing';
import { insertRow } from '@/lib/caseFile';
import { ghostBtn, inputCls, primaryBtn, type TabProps } from './caseUi';
import { useAiConsent } from '@/lib/aiConsent';
import AiSwitch from '../lawyer/AiSwitch';

type TaskDef = { id: AiTask; label: string; hint: string; needsText?: boolean; optionalText?: boolean; twoDocs?: boolean };

const TASKS: TaskDef[] = [
    { id: 'brief', label: 'Přehled spisu před jednáním', hint: 'O co jde, průběh s daty, lhůty a co chybí. Z dat spisu.' },
    { id: 'client', label: 'Shrnutí pro klienta', hint: 'Srozumitelně, bez žargonu: co se stalo a co bude dál.' },
    { id: 'draft', label: 'Koncept podání nebo dopisu', hint: 'Struktura a text z údajů spisu, chybějící místa označí [DOPLNIT].' },
    { id: 'ask', label: 'Zeptat se spisu', hint: 'Otázka nad chronologií a vybranými dokumenty, s odkazem na zdroj.' },
    { id: 'summary', label: 'Shrnout vložený text', hint: 'Datová zpráva, e-mail, rozhodnutí.', needsText: true },
    { id: 'reply', label: 'Navrhnout odpověď na text', hint: 'Koncept odpovědi na vloženou zprávu.', needsText: true },
    { id: 'check', label: 'Kontrola podání před odesláním', hint: 'Sedí účastníci, částky, data a přílohy se spisem? Chybí náležitosti?', optionalText: true },
    { id: 'meeting', label: 'Zápis z jednání a úkoly', hint: 'Z poznámek nebo diktátu udělá zápis do chronologie a navrhne úkoly.', needsText: true },
    { id: 'compare', label: 'Porovnat dvě verze dokumentu', hint: 'Co se změnilo ve smlouvě nebo návrhu protistrany a jaká jsou rizika.', twoDocs: true },
];
const TITLE: Record<AiTask, string> = { brief: 'Přehled před jednáním', client: 'Shrnutí pro klienta', draft: 'Koncept', ask: 'Odpověď', summary: 'Shrnutí', reply: 'Návrh odpovědi', check: 'Kontrola podání', meeting: 'Zápis z jednání', compare: 'Porovnání verzí' };

// Asistent (AI) nad daty věci. Advokát vidí přesně, co odejde, a odeslání vždy potvrzuje. Nic se neposílá samo.
export default function CaseAiTab({ item, bundle, userId, setBundle }: TabProps) {
    const { on: consent, set: setConsent, error: consentError } = useAiConsent();
    const [task, setTask] = useState<AiTask>('brief');
    const [text, setText] = useState('');
    const [draftType, setDraftType] = useState<DraftType>('vyzva');
    const [instructions, setInstructions] = useState('');
    const [question, setQuestion] = useState('');
    const [docs, setDocs] = useState<(Doc & { id: string })[]>([]);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [confirmed, setConfirmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [answer, setAnswer] = useState<{ text: string; task: AiTask; shield: ShieldInfo | null } | null>(null);
    const [meeting, setMeeting] = useState<(MeetingProposal & { pick: boolean[]; dues: string[] }) | null>(null);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);
    const [extraNames, setExtraNames] = useState<string[]>([]);
    const [nameInput, setNameInput] = useState('');
    const [saved, setSaved] = useState('');

    // Text dokumentů věci, který už Kancelář zná (z nahraných souborů a OCR)
    useEffect(() => {
        let a = true;
        supabase.from('case_file_text').select('file_id, body').eq('case_id', item.id).then(({ data }) => {
            if (!a || !data) return;
            const names = new Map(bundle.files.map((f) => [f.id, f.name]));
            setDocs((data as { file_id: string; body: string }[]).filter((d) => names.has(d.file_id) && d.body.trim()).map((d) => ({ id: d.file_id, name: names.get(d.file_id) ?? 'dokument', body: d.body })));
        });
        return () => { a = false; };
    }, [item.id, bundle.files]);

    const current = TASKS.find((t) => t.id === task)!;
    // Pořadí verzí pro porovnání: starší soubor jako A
    const pickedDocs = useMemo(() => { const at = new Map(bundle.files.map((f) => [f.id, f.created_at])); return docs.filter((d) => picked.has(d.id)).sort((a, b) => (at.get(a.id) ?? '').localeCompare(at.get(b.id) ?? '')); }, [docs, picked, bundle.files]);
    const outgoing = useMemo(() => {
        if (current.needsText && task !== 'meeting') return text.trim();
        return buildContext({ task, item, deadlines: bundle.deadlines, entries: bundle.entries, docs: pickedDocs, today: todayIso(), max: AI_MAX_CHARS - 200, draftType, instructions, question, pasted: task === 'check' || task === 'meeting' ? text : undefined });
    }, [current.needsText, text, task, item, bundle.deadlines, bundle.entries, pickedDocs, draftType, instructions, question]);
    // Před odesláním se zakryjí jména klienta a kontaktů věci, jména přidaná advokátem a identifikátory; odpověď se pak vrátí do čitelné podoby
    const names = useMemo(() => [...new Set([item.client_name ?? '', ...bundle.contacts.map((c) => c.name), ...extraNames].map((n) => n.trim()).filter((n) => n.length > 2))], [item.client_name, bundle.contacts, extraNames]);
    // Štít v prohlížeči: známá jména spisu, jména rozpoznaná v textu a identifikátory. Server pak totéž zopakuje se všemi klienty kanceláře.
    const prepared = useMemo(() => {
        const sh = createShield({ people: names, autoNames: true });
        const t = sh.hide(outgoing);
        return { text: t, count: sh.total(), map: sh.map };
    }, [outgoing, names]);
    const tooLong = prepared.text.length > AI_MAX_CHARS;
    const missing = current.needsText ? !text.trim() : task === 'ask' ? question.trim().length < 5 : current.twoDocs ? pickedDocs.length !== 2 : task === 'check' ? !text.trim() && pickedDocs.length === 0 : false;

    async function run() {
        setBusy(true); setError(''); setAnswer(null); setSaved(''); setMeeting(null);
        try {
            const out = await askAi(task, prepared.text);
            if (!out.ok) { setError(out.error); return; }
            // Server mohl zakrýt další údaje; text, který opravdu odešel, ukážeme celý (značky prohlížeče i serveru)
            const shield = out.shield ? { ...out.shield, counts: { ...out.shield.counts }, total: out.shield.total + prepared.count } : null;
            if (shield) for (const tagName of Object.keys(prepared.map)) { const k = tagName.slice(1, tagName.lastIndexOf(' ')); shield.counts[k] = (shield.counts[k] ?? 0) + 1; }
            const restored = restoreText(out.answer, prepared.map);
            if (task === 'meeting') {
                const m = parseMeeting(restored);
                if (!m) { setError('AI nevrátila použitelný zápis. Zkuste poznámky trochu rozvést.'); return; }
                const week = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
                setMeeting({ ...m, pick: m.tasks.map(() => true), dues: m.tasks.map((t) => t.due ?? week) });
            }
            setAnswer({ text: task === 'meeting' ? '' : restored, task, shield }); setConfirmed(false);
        } finally { setBusy(false); }
    }
    async function saveMeeting() {
        if (!meeting) return;
        try {
            const entry = await insertRow<CaseEntry>('case_entries', { case_id: item.id, user_id: userId, kind: 'event', title: meeting.title.slice(0, 200), body: `${meeting.body}\n\n(Zápis připravila AI z poznámek advokáta, zkontrolováno při uložení.)`.slice(0, 8000), happened_on: todayIso() });
            const tasks: CaseDeadline[] = [];
            for (let i = 0; i < meeting.tasks.length; i += 1) {
                if (!meeting.pick[i] || !/^\d{4}-\d{2}-\d{2}$/.test(meeting.dues[i])) continue;
                tasks.push(await insertRow<CaseDeadline>('case_deadlines', { case_id: item.id, user_id: userId, title: meeting.tasks[i].title.slice(0, 200), due_date: meeting.dues[i], kind: 'ukol' }));
            }
            setBundle((b) => ({ ...b, entries: [...b.entries, entry], deadlines: [...b.deadlines, ...tasks] }));
            setSaved(`Uloženo: zápis do chronologie${tasks.length ? ` a ${tasks.length} ${tasks.length === 1 ? 'úkol' : tasks.length < 5 ? 'úkoly' : 'úkolů'}` : ''}.`); setMeeting(null);
        } catch (e) { setSaved(e instanceof Error ? e.message : 'Nepodařilo se uložit.'); }
    }
    async function saveNote() {
        if (!answer) return;
        try {
            await insertRow('case_entries', { case_id: item.id, user_id: userId, kind: 'note', title: `${TITLE[answer.task]} (AI, ke kontrole)`, body: answer.text.slice(0, 8000), happened_on: todayIso() });
            setSaved('Uloženo do chronologie jako poznámka.');
        } catch (e) { setSaved(e instanceof Error ? e.message : 'Nepodařilo se uložit.'); }
    }

    if (consent === null) return <p className="text-sm text-slate-500" role="status">Načítám…</p>;
    if (!consent) {
        return (
            <section className="max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-5" aria-labelledby="ai-consent">
                <h2 id="ai-consent" className="flex items-center gap-2 text-lg font-bold text-amber-950"><ShieldAlert size={18} aria-hidden="true" /> Asistent (AI) je vypnutý</h2>
                <p className="mt-2 text-sm leading-relaxed text-amber-950">Asistent pošle text, který vyberete, externímu poskytovateli umělé inteligence (OpenAI), tedy mimo Kancelář a pravděpodobně mimo EU. Před odesláním Kancelář <strong>zakryje osobní údaje</strong>: jména klientů a účastníků, která vede, jména rozpoznaná v textu, adresy, data narození, rodná čísla, účty, e-maily a telefony. Nahradí je značkami jako [Osoba 1] a odpověď vám vrátí se skutečnými údaji. Rozpoznávání není neomylné (např. popis osoby nebo neobvyklé jméno), proto vždy uvidíte přesně, co odejde. Odpovědi mohou obsahovat chyby, berte je jako podklad ke kontrole. U zpráv klientů a údajů, které podléhají vaší mlčenlivosti, zvažte, zda je odeslání vhodné a zda máte souhlas klienta.</p>
                <p className="mt-2 text-xs text-amber-900">Souhlas můžete kdykoli odvolat. Bez něj server požadavek odmítne.</p>
                <button type="button" onClick={() => void setConsent(true, { confirmed: true })} className={`${primaryBtn} mt-3`}>Rozumím a zapínám asistenta</button>
                {(error || consentError) && <p role="alert" className="mt-3 text-sm text-rose-900">{error || consentError}</p>}
            </section>
        );
    }
    return (
        <div className="max-w-3xl space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Sparkles size={18} className="text-violet-700" aria-hidden="true" /> Asistent (AI)</h2>
                <p className="mt-1 text-sm text-slate-600">Vyberte, co potřebujete. Podklad se složí z údajů spisu, níže uvidíte přesně, co odejde, a nic se neodešle bez vašeho potvrzení.</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Co má asistent udělat">
                    {TASKS.map((t) => <button key={t.id} type="button" role="radio" aria-checked={task === t.id} onClick={() => { setTask(t.id); setAnswer(null); setConfirmed(false); }} className={`rounded-xl border p-3 text-left cursor-pointer ${task === t.id ? 'border-violet-500 bg-violet-50' : 'border-slate-200 hover:border-violet-300'}`}><span className="block text-sm font-semibold text-slate-900">{t.label}</span><span className="block text-xs text-slate-600">{t.hint}</span></button>)}
                </div>

                {(current.needsText || current.optionalText) && <label className="mt-4 block text-sm font-semibold text-slate-800">{task === 'meeting' ? 'Poznámky z jednání' : task === 'check' ? 'Text podání (nebo vyberte dokument níže)' : 'Text'}<textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className={`${inputCls} mt-1 font-normal`} placeholder={task === 'meeting' ? 'Napište nebo nadiktujte, co se na jednání probralo, co klient doloží a co máte udělat…' : task === 'check' ? 'Vložte koncept podání…' : 'Vložte text zprávy nebo dokumentu…'} /></label>}
                {task === 'meeting' && <p className="mt-1 text-xs text-slate-500">Tip: na telefonu klepněte do pole a použijte mikrofon na klávesnici. Diktát se přepíše přímo v telefonu, do AI pak odchází až text se zakrytými údaji.</p>}
                {task === 'compare' && <p className="mt-3 text-xs text-slate-600">Vyberte níže právě dva dokumenty. Starší nahraný bude verze A, novější verze B.</p>}
                {task === 'draft' && (
                    <div className="mt-4 grid gap-2">
                        <label className="block text-sm font-semibold text-slate-800">Druh dokumentu<select value={draftType} onChange={(e) => setDraftType(e.target.value as DraftType)} className={`${inputCls} mt-1 font-normal`}>{DRAFT_TYPES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select></label>
                        <label className="block text-sm font-semibold text-slate-800">Co v něm má být<textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={4} maxLength={2000} className={`${inputCls} mt-1 font-normal`} placeholder="např. dlužná částka 25 000 Kč za dílo dle smlouvy ze 3. 3. 2026, splatnost 10 dní, jinak žaloba" /></label>
                    </div>
                )}
                {task === 'ask' && <label className="mt-4 block text-sm font-semibold text-slate-800">Otázka<input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} className={`${inputCls} mt-1 font-normal`} placeholder="např. Kdy byla klientovi doručena žaloba a kdo ji podal?" /></label>}
                {(!current.needsText || current.twoDocs) && task !== 'meeting' && (
                    <div className="mt-4">
                        <p className="text-sm font-semibold text-slate-800">Dokumenty k přiložení <span className="font-normal text-slate-500">({docs.length ? 'text z nahraných souborů' : 'žádný soubor zatím nemá načtený text, v Souborech použijte „Přečíst text (OCR)“'})</span></p>
                        {docs.length > 0 && <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">{docs.map((d) => <li key={d.id}><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={picked.has(d.id)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(d.id); else n.delete(d.id); return n; })} /> <span className="truncate">{d.name}</span></label></li>)}</ul>}
                    </div>
                )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5" aria-labelledby="ai-preview">
                <details>
                    <summary className="cursor-pointer text-sm font-bold text-slate-900" id="ai-preview">Přesně tohle odejde poskytovateli AI ({prepared.text.length} znaků, zakryto osobních údajů: {prepared.count})</summary>
                    <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-xs leading-relaxed text-slate-800">{prepared.text || '(zatím nic)'}</pre>
                </details>
                <p className="mt-2 text-xs text-slate-600">Zakryjí se jména klienta a kontaktů spisu, jména rozpoznaná v textu, rodná čísla, účty, adresy, e-maily a telefony. Server pak text projde ještě jednou se všemi klienty a účastníky kanceláře. Odpověď se vám zobrazí zpět se skutečnými jmény{tooLong ? <span className="font-semibold text-rose-800">. Podklad je delší než {AI_MAX_CHARS} znaků, odeberte některý dokument</span> : ''}.</p>
                <div className="mt-2 text-xs text-slate-700">
                    <span className="font-semibold">Zakrývaná jména:</span>{' '}
                    {names.length === 0 && <span className="text-slate-500">zatím žádná. </span>}
                    {names.map((n) => <span key={n} className="mr-1.5 inline-block rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-950">{n}{extraNames.includes(n) && <button type="button" aria-label={`Odebrat ${n}`} onClick={() => setExtraNames(extraNames.filter((x) => x !== n))} className="ml-1 cursor-pointer">×</button>}</span>)}
                    <input value={nameInput} onChange={(e) => setNameInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const v = nameInput.trim(); if (v && !extraNames.includes(v)) setExtraNames([...extraNames, v]); setNameInput(''); } }} placeholder="Přidat jméno a Enter" aria-label="Přidat jméno k zakrytí" className="mt-1 w-44 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs" />
                </div>
                <label className="mt-3 flex items-start gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-800" /> Souhlasím s odesláním tohoto podkladu externímu poskytovateli AI.</label>
                <button type="button" disabled={!confirmed || !prepared.text.trim() || tooLong || missing || busy} onClick={() => void run()} className={`${primaryBtn} mt-3`}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} {current.label}</button>
                {missing && <p className="mt-2 text-xs text-slate-500">{current.needsText ? 'Vložte text.' : current.twoDocs ? 'Vyberte právě dva dokumenty.' : task === 'check' ? 'Vložte text podání nebo vyberte dokument.' : 'Napište otázku.'}</p>}
                {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2.5 text-sm text-rose-900">{error}</p>}
            </section>

            {meeting && answer && (
                <section className="rounded-2xl border border-violet-200 bg-white p-5" aria-labelledby="ai-meeting">
                    <h3 id="ai-meeting" className="text-sm font-bold text-slate-900">Návrh zápisu z jednání</h3>
                    <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-950"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> Připravila umělá inteligence. Nic se neuloží, dokud zápis a úkoly nezkontrolujete a nepotvrdíte.</p>
                    <AiShieldNote shield={answer.shield} />
                    <label className="mt-3 block text-sm font-semibold text-slate-800">Název<input value={meeting.title} onChange={(e) => setMeeting({ ...meeting, title: e.target.value })} className={`${inputCls} mt-1 font-normal`} /></label>
                    <label className="mt-2 block text-sm font-semibold text-slate-800">Zápis<textarea value={meeting.body} onChange={(e) => setMeeting({ ...meeting, body: e.target.value })} rows={8} className={`${inputCls} mt-1 font-normal`} /></label>
                    {meeting.tasks.length > 0 && <fieldset className="mt-3"><legend className="text-sm font-semibold text-slate-800">Navržené úkoly</legend>
                        <ul className="mt-1 space-y-1.5">{meeting.tasks.map((t, i) => <li key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
                            <input type="checkbox" checked={meeting.pick[i]} onChange={(e) => setMeeting({ ...meeting, pick: meeting.pick.map((p, j) => (j === i ? e.target.checked : p)) })} aria-label={`Uložit úkol ${t.title}`} />
                            <span className="min-w-0 flex-1">{t.title}{!t.due && <span className="ml-1 text-xs text-slate-500">(termín navržen za týden)</span>}</span>
                            <input type="date" value={meeting.dues[i]} onChange={(e) => setMeeting({ ...meeting, dues: meeting.dues.map((d, j) => (j === i ? e.target.value : d)) })} aria-label={`Termín úkolu ${t.title}`} className="rounded-lg border border-slate-300 px-2 py-1 text-xs" />
                        </li>)}</ul></fieldset>}
                    <button type="button" onClick={() => void saveMeeting()} className={`${primaryBtn} mt-3`}><CalendarPlus size={15} aria-hidden="true" /> Uložit zápis{meeting.pick.some(Boolean) ? ' a vybrané úkoly' : ''} do spisu</button>
                </section>
            )}
            {saved && !answer?.text && <p role="status" className="text-sm text-slate-700">{saved}</p>}
            {answer && answer.text && (
                <section className="rounded-2xl border border-violet-200 bg-white p-5" aria-labelledby="ai-answer">
                    <h3 id="ai-answer" className="text-sm font-bold text-slate-900">{TITLE[answer.task]}</h3>
                    <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-950"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> Vygenerováno umělou inteligencí. Není to právní posouzení ani záruka správnosti. Před použitím vše zkontrolujte{answer.task === 'draft' ? ', doplňte místa [DOPLNIT] a ověřte ustanovení [OVĚŘIT]' : ''}.</p>
                    <AiShieldNote shield={answer.shield} />
                    <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{answer.text}</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={() => { void navigator.clipboard?.writeText(answer.text); setCopied(true); window.setTimeout(() => setCopied(false), 1400); }} className={ghostBtn}><Copy size={14} aria-hidden="true" /> {copied ? 'Zkopírováno' : 'Zkopírovat'}</button>
                        <button type="button" onClick={() => void saveNote()} className={ghostBtn}><FilePlus2 size={14} aria-hidden="true" /> Uložit do chronologie</button>
                    </div>
                    {saved && <p role="status" className="mt-2 text-xs text-slate-600">{saved}</p>}
                </section>
            )}

            <AiSwitch what="Asistenta ve spisu" />
            <p className="text-xs text-slate-500">Poskytovatel by podle svých podmínek neměl data z rozhraní API používat k trénování, ověřte aktuální podmínky před nasazením.</p>
        </div>
    );
}
