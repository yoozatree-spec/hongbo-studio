import { useEffect, useMemo, useState } from 'react';
import { pageThumbnail } from '../editor/exporter';
import { makePage, makeProject } from '../editor/factory';
import { PRESETS } from '../editor/presets';
import { templatesFor } from '../editor/templates';
import { MAX_SIZE, MIN_SIZE, type Page } from '../editor/types';
import { fill, useLang, useStrings } from '../i18n';
import { navigate } from '../router';
import { saveProject } from '../storage/db';
import { Button, Field, NumberInput } from '../ui';
import { strings } from './strings';

type Choice = { id: string; label: string; pages: Page[] };

function Preview({ width, height, page }: { width: number; height: number; page: Page }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    pageThumbnail({ width, height }, page, 320).then(
      (u) => alive && setUrl(u),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [width, height, page]);
  return (
    <span className="choice-preview" style={{ aspectRatio: `${width} / ${Math.min(height, width * 1.8)}` }}>
      {url && <img src={url} alt="" />}
    </span>
  );
}

export default function NewDesignPage() {
  const t = useStrings(strings);
  const lang = useLang((s) => s.lang);
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [custom, setCustom] = useState({ width: 1080, height: 1080 });
  const [choiceId, setChoiceId] = useState('blank');
  const [busy, setBusy] = useState(false);

  const preset = PRESETS.find((p) => p.id === presetId);
  const width = preset ? preset.width : custom.width;
  const height = preset ? preset.height : custom.height;
  const sizeOk = width >= MIN_SIZE && width <= MAX_SIZE && height >= MIN_SIZE && height <= MAX_SIZE;

  const choices: Choice[] = useMemo(() => {
    if (!sizeOk) return [];
    return [{ id: 'blank', label: t.blank, pages: [makePage()] }, ...templatesFor(width, height).map((tpl) => ({ id: tpl.id, label: tpl.label[lang], pages: tpl.build(width, height, lang) }))];
  }, [width, height, lang, sizeOk, t.blank]);

  const chosen = choices.find((c) => c.id === choiceId) ?? choices[0];

  const create = async () => {
    if (!chosen || !sizeOk) return;
    setBusy(true);
    const name = chosen.id === 'blank' ? (preset ? preset.label[lang] : t.untitled) : chosen.label;
    const project = makeProject(name, preset?.id ?? 'custom', width, height, chosen.pages);
    await saveProject(project);
    navigate(`/edit/${project.id}`);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t.newTitle}</h1>
        <p className="muted">{t.newLead}</p>
      </header>

      <section className="stack">
        <h2>{t.stepSize}</h2>
        <div className="card-grid" role="radiogroup" aria-label={t.stepSize}>
          {PRESETS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={p.id === presetId} className="card card-link choice" onClick={() => setPresetId(p.id)}>
              <strong>{p.label[lang]}</strong>
              <span className="muted">
                {p.width} × {p.height}
              </span>
              <span className="muted">{p.note[lang]}</span>
            </button>
          ))}
          <button type="button" role="radio" aria-checked={presetId === 'custom'} className="card card-link choice" onClick={() => setPresetId('custom')}>
            <strong>{t.custom}</strong>
            <span className="muted">{t.customNote}</span>
          </button>
        </div>
        {presetId === 'custom' && (
          <div className="card stack custom-size">
            <div className="grid-2">
              <Field label={t.width}>
                <NumberInput value={custom.width} unit="px" onChange={(v) => setCustom({ ...custom, width: Math.round(v) })} />
              </Field>
              <Field label={t.height}>
                <NumberInput value={custom.height} unit="px" onChange={(v) => setCustom({ ...custom, height: Math.round(v) })} />
              </Field>
            </div>
            {!sizeOk && (
              <p className="field-error" role="alert">
                {fill(t.sizeError, { min: MIN_SIZE, max: MAX_SIZE })}
              </p>
            )}
          </div>
        )}
      </section>

      {sizeOk && (
        <section className="stack">
          <h2>{t.stepStart}</h2>
          <div className="choice-grid" role="radiogroup" aria-label={t.stepStart}>
            {choices.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={c.id === chosen?.id} className="card card-link choice" onClick={() => setChoiceId(c.id)}>
                <Preview width={width} height={height} page={c.pages[0]} />
                <strong>{c.label}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      <div>
        <Button variant="primary" size="lg" disabled={!sizeOk || busy} onClick={() => void create()}>
          {t.create}
        </Button>
      </div>
    </div>
  );
}
