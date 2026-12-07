import { useState } from "react";
import { isCorrectAnswer, type DefinitionItem, type FillQuestion, type MindMapNode, type StudyInteraction, type WordPuzzle } from "./assistantContext";
import { Icon } from "./icons";
import "./interactiveStudy.css";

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

function FillQuestions({ questions, onGoToPage }: { questions: FillQuestion[]; onGoToPage: (n: number) => void }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  return <ol className="study-card-questions">
    {questions.map((question, index) => {
      const value = typed[question.id] ?? "";
      const wasChecked = question.id in checked;
      return <li key={question.id} className="study-card-question">
        <p><strong>{index + 1}.</strong> {question.prompt}</p>
        <div className="study-card-row">
          <label>
            <input aria-label={`Answer for question ${index + 1}`} value={value} autoComplete="off"
              onChange={event => setTyped(current => ({ ...current, [question.id]: event.target.value }))}
              onKeyDown={event => {
                if (event.key === "Enter" && value.trim()) setChecked(current => ({ ...current, [question.id]: isCorrectAnswer(value, question.answer) }));
              }} />
          </label>
          <button type="button" className="btn ghost small" disabled={!value.trim()}
            onClick={() => setChecked(current => ({ ...current, [question.id]: isCorrectAnswer(value, question.answer) }))}>Check</button>
          <PageCite page={question.page} onGoToPage={onGoToPage} />
        </div>
        {wasChecked && <Feedback correct={!!checked[question.id]} answer={question.answer} />}
      </li>;
    })}
  </ol>;
}

function Definitions({ items, onGoToPage }: { items: DefinitionItem[]; onGoToPage: (n: number) => void }) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  return <ul className="study-card-definitions">
    {items.map(item => <li key={item.id}>
      <button type="button" className="study-card-reveal" aria-expanded={!!revealed[item.id]}
        onClick={() => setRevealed(current => ({ ...current, [item.id]: !current[item.id] }))}>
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

function MindMap({ nodes, onGoToPage }: { nodes: MindMapNode[]; onGoToPage: (n: number) => void }) {
  const [selected, setSelected] = useState<string>(nodes[0]?.id ?? "");
  const active = nodes.find(node => node.id === selected);
  const childNodes = nodes.slice(1);
  const root = nodes[0];
  return <div className="study-card-map">
    <ul className="study-card-map-list" aria-label="Concept map">
      {root && <li className="root">
        <button type="button" aria-pressed={selected === root.id} aria-label={`Concept: ${root.label}`}
          onClick={() => setSelected(root.id)}>{root.label}</button>
        {childNodes.length > 0 && <ul>
          {childNodes.map(child => <li key={child.id}>
            <button type="button" aria-pressed={selected === child.id} aria-label={`Concept: ${child.label}`}
              onClick={() => setSelected(child.id)}>{child.label}</button>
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

function Puzzle({ puzzle, onGoToPage }: { puzzle: WordPuzzle; onGoToPage: (n: number) => void }) {
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState(false);
  const [hint, setHint] = useState(false);
  return <div className="study-card-puzzle">
    <p className="study-card-scramble" aria-label="Scrambled word">{puzzle.scrambled}</p>
    <div className="study-card-row">
      <label>
        <input aria-label="Unscramble the word" value={typed} autoComplete="off"
          onChange={event => { setTyped(event.target.value); setChecked(false); }}
          onKeyDown={event => { if (event.key === "Enter" && typed.trim()) setChecked(true); }} />
      </label>
      <button type="button" className="btn ghost small" disabled={!typed.trim()} onClick={() => setChecked(true)}>Check</button>
      <button type="button" className="link small" aria-expanded={hint} onClick={() => setHint(value => !value)}>{hint ? "Hide hint" : "Show hint"}</button>
    </div>
    {hint && <p className="study-card-hint">{puzzle.hint}</p>}
    {checked && <Feedback correct={isCorrectAnswer(typed, puzzle.answer)} answer={puzzle.answer} />}
    <SourceNote source={puzzle.source} page={puzzle.page} onGoToPage={onGoToPage} />
  </div>;
}

export function InteractiveStudyCard({ interaction, onGoToPage }: { interaction: StudyInteraction; onGoToPage: (n: number) => void }) {
  if (interaction.empty) {
    return <div className="study-card-empty" role="status">
      <Icon name="info" size={15} />
      <span>{interaction.message ?? "There isn't enough readable text to build a study activity."}</span>
    </div>;
  }
  return <section className="study-card" aria-label={interaction.title}>
    <h4 className="study-card-title"><Icon name="sparkle" size={14} /> {interaction.title}</h4>
    {interaction.questions && <FillQuestions questions={interaction.questions} onGoToPage={onGoToPage} />}
    {interaction.definitions && <Definitions items={interaction.definitions} onGoToPage={onGoToPage} />}
    {interaction.nodes && <MindMap nodes={interaction.nodes} onGoToPage={onGoToPage} />}
    {interaction.puzzle && <Puzzle puzzle={interaction.puzzle} onGoToPage={onGoToPage} />}
  </section>;
}
