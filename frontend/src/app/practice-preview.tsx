'use client';

import { useState } from 'react';
import { ArrowRight, CalendarDays, Check, ClipboardCheck, FolderOpen, RotateCcw } from 'lucide-react';

const steps = [
  { icon: FolderOpen, name: 'Matter file', title: 'Start with the file.', text: 'Before court, check the parties, the file reference and the lawyer handling the case.', rows: [['Reference', 'MAT-028'], ['Lead lawyer', 'A. Bello'], ['Next hearing', '11 Jan · 09:00']] },
  { icon: CalendarDays, name: 'Court diary', title: 'Keep the source close.', text: 'After the hearing, a new filing deadline goes into the diary. The source note stays alongside it for a lawyer to check.', rows: [['Hearing', '11 Jan · Court 3, Ikeja'], ['Source', 'Counsel’s hearing note'], ['Filing deadline', '18 Jan · Unverified']] },
  { icon: ClipboardCheck, name: 'Team tasks', title: 'Give the next step an owner.', text: 'A. Bello needs a draft before filing. Try checking off the task below to see how the team tracks progress.', rows: [['Assigned to', 'T. Okafor'], ['Draft due', '14 Jan']] },
];

export default function PracticePreview() {
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(false);
  const step = steps[index];
  const last = index === steps.length - 1;
  return (
    <section id="tour" aria-labelledby="tour-title" className="bg-[#091c40] text-[#f7f9ff]">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 lg:py-20">
        <p className="mb-4 flex items-center gap-3 text-xs font-semibold tracking-[0.15em] text-[#92c2ff] uppercase">
          <span className="h-0.5 w-8 bg-current" />Interactive tour
        </p>
        <h2 id="tour-title" className="text-4xl font-medium tracking-tight sm:text-5xl">Follow a matter through chambers.</h2>
        <div className="mt-10 grid gap-8 md:grid-cols-[1fr_1.15fr] md:gap-12">
          <div className="space-y-2">
            {steps.map(({ icon: Icon, name, text, title }, i) => (
              <div key={name} className={i === index ? 'rounded-lg bg-white/8' : ''}>
                <button type="button" aria-pressed={i === index} onClick={() => setIndex(i)}
                  className="flex w-full items-center gap-4 rounded-lg p-4 text-left text-lg font-semibold hover:bg-white/5">
                  <Icon className="size-5 text-[#92c2ff]" />{name}
                  <span className="ml-auto text-sm font-normal text-[#b5c7e5]">0{i+1}</span>
                </button>
                {i === index && <p className="px-4 pb-5 text-sm leading-6 text-[#d1ddf3] sm:pl-13"><strong className="block text-white">{title}</strong>{text}</p>}
              </div>
            ))}
          </div>
          <div className="flex flex-col rounded-lg border bg-card p-5 text-foreground shadow-xl sm:p-7">
            <div aria-live="polite" className="flex-1">
              <p className="text-sm text-muted-foreground">Sample matter · {step.name}</p>
              <h3 className="mt-2 text-2xl font-semibold tracking-tight">Okoro v. Vale</h3>
              <dl className="mt-5 divide-y border-t">
                {step.rows.map(([key,value]) => (
                  <div key={key} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                    <dt className="text-muted-foreground">{key}</dt>
                    <dd className={key === 'Filing deadline' ? 'font-semibold text-warning' : 'font-medium'}>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {last && <label className="flex cursor-pointer items-center gap-3 border-t py-3 text-sm">
              <input type="checkbox" checked={done} onChange={event => setDone(event.target.checked)} className="size-5" />
              <span className={done ? 'line-through' : ''}>Draft witness statement</span>
              {done && <Check aria-label="Complete" className="ml-auto size-5 text-success" />}
            </label>}
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <span className="text-xs text-muted-foreground">{index+1} of {steps.length}</span>
              <button type="button" className="flex min-h-11 items-center gap-2 rounded-md bg-muted px-4 text-sm font-semibold hover:bg-border"
                onClick={() => { if (last) setDone(false); setIndex(last ? 0 : index+1); }}>
                {last ? <>Restart tour <RotateCcw className="size-4" /></> : <>{steps[index+1].name} <ArrowRight className="size-4" /></>}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
