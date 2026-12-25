import { useEffect, useMemo, useRef, useState } from 'react';
import { calculateAllSkills } from './calculator';
import { fetchPlayerHiscores } from './hiscores';
import { createDefaultSkillStates, SKILLS } from './skills';
import './ttm.css';
import type { HiscoreMode, SkillCalculation, SkillDefinition, SkillId, SkillRateConfig, SkillUserState } from './types';
import {
  formatCompactXp,
  formatGp,
  formatHours,
  formatNumber,
  LEVEL_99_XP,
  MAX_SKILL_XP,
  parseShorthandNumber,
} from './xp';

const STORAGE_KEY = 'osrs-optimized-ttm-v1';

interface PersistedState {
  rsn: string;
  mode: HiscoreMode;
  includeSailing: boolean;
  separatePost99: boolean;
  hoursPerDay: number;
  skills: Record<SkillId, SkillUserState>;
}

type SortKey = 'default' | 'xp' | 'xpRate' | 'gpPerXp' | 'ttm' | 'gpMax' | 'tt200m' | 'gp200m';

function loadInitialState(): PersistedState {
  const defaults = createDefaultSkillStates();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const mergedSkills = { ...defaults };
      if (parsed.skills) {
        for (const s of SKILLS) {
          if (parsed.skills[s.id]) {
            mergedSkills[s.id] = {
              currentXp: parsed.skills[s.id].currentXp ?? defaults[s.id].currentXp,
              maxRate: parsed.skills[s.id].maxRate ?? defaults[s.id].maxRate,
              post99Rate: parsed.skills[s.id].post99Rate ?? defaults[s.id].post99Rate,
            };
          }
        }
      }
      return {
        rsn: parsed.rsn ?? '',
        mode: parsed.mode ?? 'normal',
        includeSailing: parsed.includeSailing ?? true,
        separatePost99: parsed.separatePost99 ?? false,
        hoursPerDay: parsed.hoursPerDay ?? 4,
        skills: mergedSkills,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    rsn: '',
    mode: 'normal',
    includeSailing: true,
    separatePost99: false,
    hoursPerDay: 4,
    skills: defaults,
  };
}

function SkillIcon({ skill }: { skill: SkillDefinition }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="ttm-icon-box" style={{ borderColor: `${skill.color}44` }} title={skill.name}>
      {!failed ? (
        <img src={skill.wikiIcon} alt={skill.name} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span style={{ color: skill.color, fontWeight: 700, fontSize: '0.68rem' }}>
          {skill.name.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}

function EditableNumber({
  value,
  onCommit,
  className,
  formatDisplay,
  min,
  max,
  title,
}: {
  value: number;
  onCommit: (num: number) => void;
  className: string;
  formatDisplay: (v: number) => string;
  min?: number;
  max?: number;
  title?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!editing) setDraft(formatDisplay(value));
  }, [value, editing, formatDisplay]);

  const commit = () => {
    setEditing(false);
    const parsed = parseShorthandNumber(draft);
    if (parsed === null) {
      setDraft(formatDisplay(value));
      return;
    }
    let next = parsed;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onCommit(next);
  };

  return (
    <input
      type="text"
      className={className}
      value={editing ? draft : formatDisplay(value)}
      title={title}
      onFocus={(e) => {
        setEditing(true);
        setDraft(String(value));
        setTimeout(() => e.target.select(), 0);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') {
          setEditing(false);
          setDraft(formatDisplay(value));
        }
      }}
    />
  );
}

function formatDaysEstimate(hours: number, hoursPerDay: number): string {
  if (hours <= 0) return 'Done!';
  const days = hours / Math.max(0.5, hoursPerDay);
  if (days >= 365) return `${(days / 365).toFixed(1)}y (${Math.ceil(days)}d)`;
  return `${days.toFixed(1)}d`;
}

export default function TtmPage() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hideMaxed, setHideMaxed] = useState(false);
  const [loadingHiscores, setLoadingHiscores] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [breakdownTarget, setBreakdownTarget] = useState<'max' | '200m'>('max');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Time to Max & 200M · OSRS Optimized';
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const { rows, totals } = useMemo(
    () => calculateAllSkills(state.skills, state.includeSailing, state.separatePost99),
    [state.skills, state.includeSailing, state.separatePost99],
  );

  const visibleRows = useMemo(() => {
    const list = hideMaxed ? rows.filter((r) => !r.isMaxed) : [...rows];
    if (sortKey !== 'default') {
      list.sort((a, b) => {
        let va = 0;
        let vb = 0;
        switch (sortKey) {
          case 'xp': va = a.currentXp; vb = b.currentXp; break;
          case 'xpRate': va = a.maxRate.xpPerHour; vb = b.maxRate.xpPerHour; break;
          case 'gpPerXp': va = a.maxRate.gpPerXp; vb = b.maxRate.gpPerXp; break;
          case 'ttm': va = a.hoursToMax; vb = b.hoursToMax; break;
          case 'gpMax': va = a.gpToMax; vb = b.gpToMax; break;
          case 'tt200m': va = a.hoursTo200m; vb = b.hoursTo200m; break;
          case 'gp200m': va = a.gpTo200m; vb = b.gpTo200m; break;
        }
        return sortDir === 'asc' ? va - vb : vb - va;
      });
    }
    return list;
  }, [rows, hideMaxed, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'default' ? 'asc' : 'desc');
    }
  };

  const arrow = (key: SortKey) => (sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');

  const updateXp = (skillId: SkillId, xp: number) => {
    setState((prev) => ({
      ...prev,
      skills: { ...prev.skills, [skillId]: { ...prev.skills[skillId], currentXp: xp } },
    }));
  };

  const updateRate = (
    skillId: SkillId,
    bracket: 'maxRate' | 'post99Rate',
    patch: Partial<SkillRateConfig>,
  ) => {
    setState((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [skillId]: {
          ...prev.skills[skillId],
          [bracket]: { ...prev.skills[skillId][bracket], ...patch },
        },
      },
    }));
  };

  const handleFetchHiscores = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.rsn.trim()) return;
    setLoadingHiscores(true);
    setBanner(null);
    try {
      const xpMap = await fetchPlayerHiscores(state.rsn, state.mode);
      setState((prev) => {
        const nextSkills = { ...prev.skills };
        for (const [id, xp] of Object.entries(xpMap)) {
          const sid = id as SkillId;
          if (nextSkills[sid] && typeof xp === 'number') {
            nextSkills[sid] = { ...nextSkills[sid], currentXp: xp };
          }
        }
        return { ...prev, skills: nextSkills };
      });
      setBanner({ type: 'success', text: `Hiscores loaded for "${state.rsn.trim()}" (${state.mode}).` });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch Hiscores.',
      });
    } finally {
      setLoadingHiscores(false);
    }
  };

  const handleResetRates = () => {
    const defaults = createDefaultSkillStates();
    setState((prev) => {
      const next = { ...prev.skills };
      for (const s of SKILLS) {
        next[s.id] = { ...next[s.id], maxRate: defaults[s.id].maxRate, post99Rate: defaults[s.id].post99Rate };
      }
      return { ...prev, skills: next };
    });
    setBanner({ type: 'success', text: 'Rates reset to TempleOSRS EHP defaults.' });
  };

  const handleResetXp = () => {
    const defaults = createDefaultSkillStates();
    setState((prev) => {
      const next = { ...prev.skills };
      for (const s of SKILLS) next[s.id] = { ...next[s.id], currentXp: defaults[s.id].currentXp };
      return { ...prev, skills: next };
    });
    setBanner({ type: 'success', text: 'XP reset to level 3.' });
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `osrs-ttm-${state.rsn.trim() || 'custom'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<PersistedState>;
        if (!parsed.skills) throw new Error('Invalid file.');
        const defaults = createDefaultSkillStates();
        const merged = { ...defaults };
        for (const s of SKILLS) if (parsed.skills[s.id]) merged[s.id] = parsed.skills[s.id];
        setState((prev) => ({
          ...prev,
          rsn: parsed.rsn ?? prev.rsn,
          mode: parsed.mode ?? prev.mode,
          includeSailing: parsed.includeSailing ?? prev.includeSailing,
          separatePost99: parsed.separatePost99 ?? prev.separatePost99,
          hoursPerDay: parsed.hoursPerDay ?? prev.hoursPerDay,
          skills: merged,
        }));
        setBanner({ type: 'success', text: 'Config imported.' });
      } catch {
        setBanner({ type: 'error', text: 'Failed to import JSON.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const maxPct =
    totals.totalMaxTargetXp > 0
      ? Math.min(100, ((totals.totalMaxTargetXp - totals.totalRemainingToMaxXp) / totals.totalMaxTargetXp) * 100)
      : 100;
  const capPct =
    totals.total200mTargetXp > 0
      ? Math.min(100, ((totals.total200mTargetXp - totals.totalRemainingTo200mXp) / totals.total200mTargetXp) * 100)
      : 100;

  const topHours = [...rows]
    .map((r) => ({ skill: r.skill, hours: breakdownTarget === 'max' ? r.hoursToMax : r.hoursTo200m }))
    .filter((r) => r.hours > 0)
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 8);
  const maxHoursVal = topHours[0]?.hours || 1;

  const topGp = [...rows]
    .map((r) => ({ skill: r.skill, gp: breakdownTarget === 'max' ? r.gpToMax : r.gpTo200m }))
    .filter((r) => Math.abs(r.gp) > 0)
    .sort((a, b) => Math.abs(b.gp) - Math.abs(a.gp))
    .slice(0, 8);
  const maxGpVal = Math.abs(topGp[0]?.gp || 1);

  const renderMethodSelect = (row: SkillCalculation, bracket: 'maxRate' | 'post99Rate', tag?: string) => {
    const rate = bracket === 'maxRate' ? row.maxRate : row.post99Rate;
    return (
      <div className="ttm-rate-row">
        {tag && <span className="ttm-tag">{tag}</span>}
        <select
          className="ttm-select"
          value={rate.methodId}
          onChange={(e) => {
            const val = e.target.value;
            if (val === 'custom') {
              updateRate(row.skill.id, bracket, { methodId: 'custom' });
              return;
            }
            const preset = row.skill.methods.find((m) => m.id === val);
            if (preset) {
              updateRate(row.skill.id, bracket, {
                methodId: preset.id,
                xpPerHour: preset.xpPerHour,
                gpPerXp: preset.gpPerXp,
                zeroTime: Boolean(preset.zeroTime),
              });
            }
          }}
        >
          {row.skill.methods.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </div>
    );
  };

  return (
    <main className="app ttm-page">
      <header className="ttm-topbar">
        <div className="ttm-title">
          <h1>Time to Max &amp; 200M All</h1>
          <p>TempleOSRS EHP defaults · Customizable XP/hr, methods &amp; GP/XP cost/profit</p>
        </div>

        <form className="ttm-controls" onSubmit={handleFetchHiscores}>
          <div className="ttm-lookup">
            <input
              type="text"
              placeholder="RSN (Hiscores)..."
              maxLength={12}
              value={state.rsn}
              onChange={(e) => setState((p) => ({ ...p, rsn: e.target.value }))}
            />
            <select
              value={state.mode}
              onChange={(e) => setState((p) => ({ ...p, mode: e.target.value as HiscoreMode }))}
              aria-label="Account mode"
            >
              <option value="normal">Main</option>
              <option value="ironman">Ironman</option>
              <option value="hardcore">HCIM</option>
              <option value="ultimate">UIM</option>
            </select>
            <button
              type="submit"
              className="ttm-btn ttm-btn-primary"
              disabled={loadingHiscores || !state.rsn.trim()}
            >
              {loadingHiscores ? 'Loading...' : 'Lookup'}
            </button>
          </div>
          <button type="button" className="ttm-btn" onClick={handleExport}>
            Export
          </button>
          <button type="button" className="ttm-btn" onClick={() => fileInputRef.current?.click()}>
            Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={handleImport}
          />
        </form>
      </header>

      {banner && (
        <div className={`ttm-banner ${banner.type}`}>
          <span>{banner.text}</span>
          <button type="button" className="ttm-btn ttm-btn-sm" onClick={() => setBanner(null)}>
            ×
          </button>
        </div>
      )}

      <div className="ttm-kpi-grid">
        <div className="ttm-kpi-card">
          <div className="ttm-kpi-head">
            <span>Time to Max (TTM)</span>
            <span className="ttm-gold mono">
              {totals.maxedSkillsCount}/{totals.totalSkillsCount} 99s
            </span>
          </div>
          <div className="ttm-kpi-val mono ttm-gold">{formatHours(totals.totalHoursToMax)}</div>
          <div className="ttm-progress">
            <div style={{ width: `${maxPct.toFixed(1)}%`, background: 'var(--ttm-gold)' }} />
          </div>
          <div className="ttm-kpi-sub">
            <span>Left: {formatCompactXp(totals.totalRemainingToMaxXp)} XP</span>
            <span>{formatDaysEstimate(totals.totalHoursToMax, state.hoursPerDay)}</span>
          </div>
        </div>

        <div className="ttm-kpi-card">
          <div className="ttm-kpi-head">
            <span>Time to 200M All</span>
            <span className="ttm-cyan mono">
              {totals.skills200mCount}/{totals.totalSkillsCount} 200M
            </span>
          </div>
          <div className="ttm-kpi-val mono ttm-cyan">{formatHours(totals.totalHoursTo200m)}</div>
          <div className="ttm-progress">
            <div style={{ width: `${capPct.toFixed(1)}%`, background: 'var(--ttm-cyan)' }} />
          </div>
          <div className="ttm-kpi-sub">
            <span>Left: {formatCompactXp(totals.totalRemainingTo200mXp)} XP</span>
            <span>{formatDaysEstimate(totals.totalHoursTo200m, state.hoursPerDay)}</span>
          </div>
        </div>

        <div className="ttm-kpi-card">
          <div className="ttm-kpi-head">
            <span>Total GP (To Max)</span>
            <span className="mono ttm-muted">Cost / Profit</span>
          </div>
          <div className={`ttm-kpi-val mono ${totals.netGpToMax >= 0 ? 'ttm-green' : 'ttm-red'}`}>
            {formatGp(totals.netGpToMax)}
          </div>
          <div className="ttm-kpi-sub">
            <span className="ttm-red">Cost: {formatGp(totals.costGpToMax, false)}</span>
            <span className="ttm-green">Profit: {formatGp(totals.profitGpToMax)}</span>
          </div>
        </div>

        <div className="ttm-kpi-card">
          <div className="ttm-kpi-head">
            <span>Total GP (To 200M)</span>
            <span className="mono ttm-muted">Cost / Profit</span>
          </div>
          <div className={`ttm-kpi-val mono ${totals.netGpTo200m >= 0 ? 'ttm-green' : 'ttm-red'}`}>
            {formatGp(totals.netGpTo200m)}
          </div>
          <div className="ttm-kpi-sub">
            <span className="ttm-red">Cost: {formatGp(totals.costGpTo200m, false)}</span>
            <span className="ttm-green">Profit: {formatGp(totals.profitGpTo200m)}</span>
          </div>
        </div>
      </div>

      <div className="ttm-toolbar">
        <div className="ttm-toolbar-group">
          <button
            type="button"
            className={`ttm-chip ${state.separatePost99 ? 'active' : ''}`}
            onClick={() => setState((p) => ({ ...p, separatePost99: !p.separatePost99 }))}
          >
            Separate 1-99 vs 99-200M
          </button>
          <button
            type="button"
            className={`ttm-chip ${state.includeSailing ? 'active' : ''}`}
            onClick={() => setState((p) => ({ ...p, includeSailing: !p.includeSailing }))}
          >
            Include Sailing (24)
          </button>
          <button
            type="button"
            className={`ttm-chip ${hideMaxed ? 'active' : ''}`}
            onClick={() => setHideMaxed((v) => !v)}
          >
            Hide 99s
          </button>
        </div>

        <div className="ttm-toolbar-group">
          <label className="ttm-pace">
            <span>Pace:</span>
            <input
              type="number"
              min={0.5}
              max={24}
              step={0.5}
              value={state.hoursPerDay}
              onChange={(e) =>
                setState((p) => ({
                  ...p,
                  hoursPerDay: Math.max(0.5, Math.min(24, Number(e.target.value) || 4)),
                }))
              }
            />
            <span>h/day</span>
          </label>
          <button type="button" className="ttm-btn ttm-btn-sm" onClick={handleResetRates}>
            Reset Rates
          </button>
          <button type="button" className="ttm-btn ttm-btn-sm" onClick={handleResetXp}>
            Reset XP
          </button>
        </div>
      </div>

      <div className="ttm-table-wrap">
        <table className="ttm-table">
          <thead>
            <tr>
              <th onClick={() => handleSort('default')}>Skill{arrow('default')}</th>
              <th className="num" onClick={() => handleSort('xp')}>Current XP{arrow('xp')}</th>
              <th>Method</th>
              <th className="num" onClick={() => handleSort('xpRate')}>XP / hr{arrow('xpRate')}</th>
              <th className="num" onClick={() => handleSort('gpPerXp')}>GP / XP{arrow('gpPerXp')}</th>
              <th className="num" onClick={() => handleSort('ttm')}>To Max{arrow('ttm')}</th>
              <th className="num" onClick={() => handleSort('gpMax')}>GP Max{arrow('gpMax')}</th>
              <th className="num" onClick={() => handleSort('tt200m')}>To 200M{arrow('tt200m')}</th>
              <th className="num" onClick={() => handleSort('gp200m')}>GP 200M{arrow('gp200m')}</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.skill.id} className={row.is200m ? 'is-200m' : undefined}>
                <td>
                  <div className="ttm-skill-cell">
                    <SkillIcon skill={row.skill} />
                    <span className="ttm-skill-name">{row.skill.name}</span>
                    <span
                      className={`ttm-lvl-pill mono ${
                        row.is200m ? 'capped' : row.isMaxed ? 'maxed' : ''
                      }`}
                    >
                      {row.level}
                      {row.virtualLevel > 99 ? `/${row.virtualLevel}` : ''}
                    </span>
                  </div>
                </td>

                <td className="num">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 5 }}>
                    <EditableNumber
                      value={row.currentXp}
                      min={0}
                      max={MAX_SKILL_XP}
                      className="ttm-input xp mono"
                      formatDisplay={(v) => formatNumber(v)}
                      onCommit={(num) => updateXp(row.skill.id, Math.round(num))}
                    />
                    {!row.isMaxed && (
                      <button
                        type="button"
                        className="ttm-btn ttm-btn-sm"
                        onClick={() => updateXp(row.skill.id, LEVEL_99_XP)}
                      >
                        99
                      </button>
                    )}
                  </div>
                </td>

                <td>
                  <div className="ttm-rate-stack">
                    {renderMethodSelect(row, 'maxRate', state.separatePost99 ? '1-99' : undefined)}
                    {state.separatePost99 && renderMethodSelect(row, 'post99Rate', '99-200M')}
                  </div>
                </td>

                <td className="num">
                  <div className="ttm-rate-stack" style={{ alignItems: 'flex-end' }}>
                    <div className="ttm-rate-row">
                      <EditableNumber
                        value={row.maxRate.xpPerHour}
                        min={0}
                        max={20_000_000}
                        className="ttm-input rate mono"
                        formatDisplay={(v) => formatCompactXp(v)}
                        onCommit={(num) =>
                          updateRate(row.skill.id, 'maxRate', { methodId: 'custom', xpPerHour: Math.round(num) })
                        }
                      />
                      <button
                        type="button"
                        className={`ttm-zero-btn ${row.maxRate.zeroTime ? 'active' : ''}`}
                        onClick={() => updateRate(row.skill.id, 'maxRate', { zeroTime: !row.maxRate.zeroTime })}
                      >
                        0-time
                      </button>
                    </div>
                    {state.separatePost99 && (
                      <div className="ttm-rate-row">
                        <EditableNumber
                          value={row.post99Rate.xpPerHour}
                          min={0}
                          max={20_000_000}
                          className="ttm-input rate mono"
                          formatDisplay={(v) => formatCompactXp(v)}
                          onCommit={(num) =>
                            updateRate(row.skill.id, 'post99Rate', { methodId: 'custom', xpPerHour: Math.round(num) })
                          }
                        />
                        <button
                          type="button"
                          className={`ttm-zero-btn ${row.post99Rate.zeroTime ? 'active' : ''}`}
                          onClick={() =>
                            updateRate(row.skill.id, 'post99Rate', { zeroTime: !row.post99Rate.zeroTime })
                          }
                        >
                          0-time
                        </button>
                      </div>
                    )}
                  </div>
                </td>

                <td className="num">
                  <div className="ttm-rate-stack" style={{ alignItems: 'flex-end' }}>
                    <EditableNumber
                      value={row.maxRate.gpPerXp}
                      className={`ttm-input gp mono ${
                        row.maxRate.gpPerXp < 0 ? 'ttm-red' : row.maxRate.gpPerXp > 0 ? 'ttm-green' : ''
                      }`}
                      formatDisplay={(v) => (v > 0 ? `+${v}` : String(v))}
                      onCommit={(num) =>
                        updateRate(row.skill.id, 'maxRate', { methodId: 'custom', gpPerXp: Number(num.toFixed(2)) })
                      }
                    />
                    {state.separatePost99 && (
                      <EditableNumber
                        value={row.post99Rate.gpPerXp}
                        className={`ttm-input gp mono ${
                          row.post99Rate.gpPerXp < 0 ? 'ttm-red' : row.post99Rate.gpPerXp > 0 ? 'ttm-green' : ''
                        }`}
                        formatDisplay={(v) => (v > 0 ? `+${v}` : String(v))}
                        onCommit={(num) =>
                          updateRate(row.skill.id, 'post99Rate', {
                            methodId: 'custom',
                            gpPerXp: Number(num.toFixed(2)),
                          })
                        }
                      />
                    )}
                  </div>
                </td>

                <td className="num mono">
                  {row.isMaxed ? (
                    <span className="ttm-gold">Maxed</span>
                  ) : row.maxRate.zeroTime ? (
                    <span className="ttm-cyan">0-time</span>
                  ) : (
                    formatHours(row.hoursToMax)
                  )}
                </td>

                <td className={`num mono ${row.gpToMax < 0 ? 'ttm-red' : row.gpToMax > 0 ? 'ttm-green' : 'ttm-muted'}`}>
                  {row.isMaxed ? '—' : formatGp(row.gpToMax)}
                </td>

                <td className="num mono">
                  {row.is200m ? (
                    <span className="ttm-green">200M</span>
                  ) : row.hoursTo200m === 0 && row.maxRate.zeroTime && row.post99Rate.zeroTime ? (
                    <span className="ttm-cyan">0-time</span>
                  ) : (
                    formatHours(row.hoursTo200m)
                  )}
                </td>

                <td className={`num mono ${row.gpTo200m < 0 ? 'ttm-red' : row.gpTo200m > 0 ? 'ttm-green' : 'ttm-muted'}`}>
                  {row.is200m ? '—' : formatGp(row.gpTo200m)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>
                Total ({totals.totalLevel}/{totals.maxPossibleLevel})
              </td>
              <td className="num mono">{formatCompactXp(totals.totalCurrentXp)}</td>
              <td colSpan={3} className="ttm-muted" style={{ fontWeight: 400, fontSize: '0.75rem' }}>
                0-time skills add 0 active hours while still counting GP.
              </td>
              <td className="num mono ttm-gold">{formatHours(totals.totalHoursToMax)}</td>
              <td className={`num mono ${totals.netGpToMax >= 0 ? 'ttm-green' : 'ttm-red'}`}>
                {formatGp(totals.netGpToMax)}
              </td>
              <td className="num mono ttm-cyan">{formatHours(totals.totalHoursTo200m)}</td>
              <td className={`num mono ${totals.netGpTo200m >= 0 ? 'ttm-green' : 'ttm-red'}`}>
                {formatGp(totals.netGpTo200m)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="ttm-breakdown">
        <div className="ttm-panel-card">
          <h3>
            <span>Top Hours ({breakdownTarget === 'max' ? 'To Max' : 'To 200M'})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`ttm-btn ttm-btn-sm ${breakdownTarget === 'max' ? 'ttm-btn-active' : ''}`}
                onClick={() => setBreakdownTarget('max')}
              >
                Max
              </button>
              <button
                type="button"
                className={`ttm-btn ttm-btn-sm ${breakdownTarget === '200m' ? 'ttm-btn-active' : ''}`}
                onClick={() => setBreakdownTarget('200m')}
              >
                200M
              </button>
            </div>
          </h3>
          <div className="ttm-bar-list">
            {topHours.map((item) => (
              <div key={item.skill.id} className="ttm-bar-item">
                <span>{item.skill.name}</span>
                <div className="ttm-bar-track">
                  <div
                    className="ttm-bar-fill"
                    style={{ width: `${(item.hours / maxHoursVal) * 100}%`, background: item.skill.color }}
                  />
                </div>
                <span className="mono" style={{ textAlign: 'right' }}>
                  {formatHours(item.hours)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="ttm-panel-card">
          <h3>
            <span>Top GP Impact ({breakdownTarget === 'max' ? 'To Max' : 'To 200M'})</span>
          </h3>
          <div className="ttm-bar-list">
            {topGp.map((item) => (
              <div key={item.skill.id} className="ttm-bar-item">
                <span>{item.skill.name}</span>
                <div className="ttm-bar-track">
                  <div
                    className="ttm-bar-fill"
                    style={{
                      width: `${(Math.abs(item.gp) / maxGpVal) * 100}%`,
                      background: item.gp >= 0 ? 'var(--ttm-green)' : 'var(--ttm-red)',
                    }}
                  />
                </div>
                <span className={`mono ${item.gp >= 0 ? 'ttm-green' : 'ttm-red'}`} style={{ textAlign: 'right' }}>
                  {formatGp(item.gp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
