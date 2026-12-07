import { useState } from "react";
import { isCorrectAnswer, type DefinitionItem, type FillQuestion, type MindMapNode, type StudyActivityState, type StudyInteraction, type WordPuzzle } from "./assistantContext";
import { Icon } from "./icons";
import "./interactiveStudy.css";

export interface InteractiveStudyCardProps {
  interaction: StudyInteraction;
  onGoToPage: (n: number) => void;
  onActivityChange: (patch: Partial<StudyActivityState>) => void;
}

function PageCite({ page, onGoToPage }: { page: number; onGoToPage: (n: number) => void }) {
  return <button type="button" className="study-card-page" onClick={() => onGoToPage(page)} aria-label={`Go to page ${page}`}>p. {page}</button>;
}

function SourceNote({ source, page, onGoToPage }: { source: string; page: number; onGoToPage: (n: number) => void }) {
  return <div className="study-card-source"><PageCite page={page} onGoToPage={onGoToPage} /><span>{source}</span></div>;
}

function Feedback({ correct, answer }: { correct: boolean; answer: string }) {
  return <p className={`study-card-feedback ${correct ? "correct" : "incorrect"}`} role="status">
    {correct ? "Correct!" : `Not quite. The answer is “${answer}”.`}
  </p>;
}

function FillQuestions({ questions, activity, onGoToPage, onActivityChange }: {
  questions: FillQuestion[];
  activity: StudyActivityState;
  onGoToPage: (n: number) => void;
  onActivityChange: (patch: Partial<StudyActivityState>) => void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>(() => ({ ...activity.responses }));
  const [checked, setChecked] = useState<Record<string, boolean>>(() => ({ ...activity.results }));
  const type = (id: string, value: string) => {
    const next = { ...typed, [id]: value };
    setTyped(next);
    onActivityChange({ responses: next });
  };
  const check = (question: FillQuestion) => {
    const correct = isCorrectAnswer(typed[question.id] ?? "", question.answer);
    const next = { ...checked, [question.id]: correct };
    setChecked(next);
    onActivityChange({ results: next });
  };
  return <ol className="study-card-questions">
    {questions.map((question, index) => {
      const value = typed[question.id] ?? "";
      const wasChecked = question.id in checked;
      return <li key={question.id} className="study-card-question">
        <p><strong>{index + 1}.</strong> {question.prompt}</p>
        <div className="study-card-row">
          <label>
            <input aria-label={`Answer for question ${index + 1}`} value={value} autoComplete="off"
              onChange={event => type(question.id, event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && value.trim()) check(question);
              }} />
          </label>
          <button type="button" className="btn ghost small" disabled={!value.trim()}
            onClick={() => check(question)}>Check</button>
          <PageCite page={question.page} onGoToPage={onGoToPage} />
        </div>
        {wasChecked && <Feedback correct={!!checked[question.id]} answer={question.answer} />}
      </li>;
    })}
  </ol>;
}

function Definitions({ items, activity, onGoToPage, onActivityChange }: {
  items: DefinitionItem[];
  activity: StudyActivityState;
  onGoToPage: (n: number) => void;
  onActivityChange: (patch: Partial<StudyActivityState>) => void;
}) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((activity.viewed ?? []).map(id => [id, true])));
  const toggle = (id: string) => {
    const next = { ...revealed, [id]: !revealed[id] };
    setRevealed(next);
    onActivityChange({ viewed: Object.keys(next).filter(key => next[key]) });
  };
  return <ul className="study-card-definitions">
    {items.map(item => <li key={item.id}>
      <button type="button" className="study-card-reveal" aria-expanded={!!revealed[item.id]}
        onClick={() => toggle(item.id)}>
        <Icon name={revealed[item.id] ? "chevronDown" : "chevronRight"} size={14} />
        <span>{item.term}</span>
      </button>
      {revealed[item.id] && <div className="study-card-revealed">
        <p>{item.definition}</p>
        <SourceNote source={item.source} page={item.page} onGoToPage={onGoToPage} />
      </div>}
    </li>)}
  </ul>;
}

function MindMap({ nodes, activity, onGoToPage, onActivityChange }: {
  nodes: MindMapNode[];
  activity: StudyActivityState;
  onGoToPage: (n: number) => void;
  onActivityChange: (patch: Partial<StudyActivityState>) => void;
}) {
  const [selected, setSelected] = useState(() => activity.selected ?? nodes[0]?.label ?? "");
  const active = nodes.find(node => node.label === selected || node.id === selected);
  const childNodes = nodes.slice(1);
  const root = nodes[0];
  const select = (label: string) => { setSelected(label); onActivityChange({ selected: label }); };
  return <div className="study-card-map">
    <ul className="study-card-map-list" aria-label="Concept map">
      {root && <li className="root">
        <button type="button" aria-pressed={selected === root.label || selected === root.id} aria-label={`Concept: ${root.label}`}
          onClick={() => select(root.label)}>{root.label}</button>
        {childNodes.length > 0 && <ul>
          {childNodes.map(child => <li key={child.id}>
            <button type="button" aria-pressed={selected === child.label || selected === child.id} aria-label={`Concept: ${child.label}`}
              onClick={() => select(child.label)}>{child.label}</button>
          </li>)}
        </ul>}
      </li>}
    </ul>
    <div className="study-card-map-detail" role="status">
      {active?.snippet ? <>
        <strong>{active.label}</strong>
        <SourceNote source={active.snippet} page={active.page ?? 1} onGoToPage={onGoToPage} />
      </> : <p>Select a concept to see the sentence it came from.</p>}
    </div>
  </div>;
}

function Puzzle({ puzzle, activity, onGoToPage, onActivityChange }: {
  puzzle: WordPuzzle;
  activity: StudyActivityState;
  onGoToPage: (n: number) => void;
  onActivityChange: (patch: Partial<StudyActivityState>) => void;
}) {
  const [typed, setTyped] = useState(() => activity.responses?.puzzle ?? "");
  const [checked, setChecked] = useState(() => typeof activity.results?.puzzle === "boolean");
  const [hint, setHint] = useState(false);
  const type = (value: string) => {
    setTyped(value);
    setChecked(false);
    onActivityChange({ responses: { ...activity.responses, puzzle: value } });
  };
  const check = () => {
    const correct = isCorrectAnswer(typed, puzzle.answer);
    setChecked(true);
    onActivityChange({
      responses: { ...activity.responses, puzzle: typed },
      results: { ...activity.results, puzzle: correct },
    });
  };
  return <div className="study-card-puzzle">
    <p className="study-card-scramble" aria-label="Scrambled word">{puzzle.scrambled}</p>
    <div className="study-card-row">
      <label>
        <input aria-label="Unscramble the word" value={typed} autoComplete="off"
          onChange={event => type(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && typed.trim()) check(); }} />
      </label>
      <button type="button" className="btn ghost small" disabled={!typed.trim()} onClick={check}>Check</button>
      <button type="button" className="link small" aria-expanded={hint} onClick={() => setHint(value => !value)}>{hint ? "Hide hint" : "Show hint"}</button>
    </div>
    {hint && <p className="study-card-hint">{puzzle.hint}</p>}
    {checked && <Feedback correct={isCorrectAnswer(typed, puzzle.answer)} answer={puzzle.answer} />}
    <SourceNote source={puzzle.source} page={puzzle.page} onGoToPage={onGoToPage} />
  </div>;
}

export function InteractiveStudyCard({ interaction, onGoToPage, onActivityChange }: InteractiveStudyCardProps) {
  if (interaction.empty) {
    return <div className="study-card-empty" role="status">
      <Icon name="info" size={15} />
      <span>There isn't enough readable text to build a study activity.</span>
    </div>;
  }
  const activity = interaction.activity ?? {};
  return <section className="study-card" aria-label={interaction.title}>
    <h4 className="study-card-title"><Icon name="sparkle" size={14} /> {interaction.title}</h4>
    {interaction.questions && <FillQuestions questions={interaction.questions} activity={activity} onGoToPage={onGoToPage} onActivityChange={onActivityChange} />}
    {interaction.definitions && <Definitions items={interaction.definitions} activity={activity} onGoToPage={onGoToPage} onActivityChange={onActivityChange} />}
    {interaction.nodes && <MindMap nodes={interaction.nodes} activity={activity} onGoToPage={onGoToPage} onActivityChange={onActivityChange} />}
    {interaction.puzzle && <Puzzle puzzle={interaction.puzzle} activity={activity} onGoToPage={onGoToPage} onActivityChange={onActivityChange} />}
  </section>;
}
