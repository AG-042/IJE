"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRightIcon, ArrowUpRightIcon, CaretDownIcon, CheckIcon, PencilSimpleIcon, XIcon } from "../components/icons";

import IjeCompanion from "../components/ije-companion";
import { getNextOnboardingStep } from "./question-provider";

const MIN_GOAL_LENGTH = 15;
const MAX_GOAL_LENGTH = 600;
const MAX_ANSWER_LENGTH = 1000;

const INTERPRETATION_FIELDS = [
  { key: "desiredOutcome", label: "Desired outcome", multiline: true, required: true },
  { key: "skillArea", label: "Skill area", required: true },
  { key: "startingPoint", label: "Starting point", multiline: true },
  { key: "timeAvailable", label: "Time available" },
  { key: "preferredApproach", label: "Preferred approach", multiline: true },
  { key: "constraints", label: "Constraints", multiline: true },
  { key: "deadline", label: "Deadline", type: "date" },
];

function validateGoal(value) {
  const length = value.trim().length;

  if (!length) return "Tell us what you’re curious to learn.";
  if (length < MIN_GOAL_LENGTH) return "Add a little more detail so we have something useful to shape.";
  return "";
}

function Progress({ stage }) {
  const steps = ["Your spark", "Make it fit", "Ready"];

  return (
    <div className="onboarding-progress" aria-label={`Onboarding progress: ${steps[stage - 1]}`}>
      <div className="progress-track" aria-hidden="true">
        {steps.map((step, index) => (
          <span
            className={index < stage ? "progress-segment progress-segment-active" : "progress-segment"}
            key={step}
          />
        ))}
      </div>
      <div className="progress-copy">
        <span>{steps[stage - 1]}</span>
        <span>{stage} of 3</span>
      </div>
    </div>
  );
}

function ChoiceAnswer({
  question,
  answerDraft,
  answerError,
  customMode,
  selectedOption,
  answerRef,
  onAnswerChange,
  onCustom,
  onSelect,
}) {
  return (
    <div className="choice-answer">
      <div className="quick-options" role="radiogroup" aria-label={question.prompt}>
        {question.options.map((option) => (
          <label
            className={selectedOption === option.value ? "choice-pill choice-pill-selected" : "choice-pill"}
            key={option.value}
          >
            <input className="sr-only" type="radio" name={question.key} value={option.value} checked={selectedOption === option.value} onChange={() => onSelect(option)} />
            <span className="choice-dot" aria-hidden="true">{selectedOption === option.value ? <CheckIcon size={12} weight="bold" /> : null}</span>
            {option.label}
          </label>
        ))}
      </div>

      <button
        className={customMode ? "custom-answer-toggle custom-answer-toggle-active" : "custom-answer-toggle"}
        type="button"
        aria-expanded={customMode}
        onClick={onCustom}
      >
        <PencilSimpleIcon size={18} aria-hidden="true" /> Say it your way
      </button>

      {customMode ? (
        <div className="custom-answer-field">
          <label className="sr-only" htmlFor={`answer-${question.key}`}>
            Your answer to: {question.prompt}
          </label>
          <textarea
            ref={answerRef}
            id={`answer-${question.key}`}
            value={answerDraft}
            onChange={(event) => onAnswerChange(event.target.value)}
            placeholder="What would you like us to know?"
            rows={3}
            maxLength={MAX_ANSWER_LENGTH}
            aria-describedby="answer-error"
            aria-invalid={Boolean(answerError)}
          />
        </div>
      ) : null}

      {answerError ? (
        <p className="field-error" id="answer-error" role="alert">
          {answerError}
        </p>
      ) : null}
    </div>
  );
}

export default function GoalOnboarding({
  initialGoal = "",
  questionProvider = getNextOnboardingStep,
}) {
  const [goalDraft, setGoalDraft] = useState(initialGoal);
  const [goal, setGoal] = useState("");
  const [goalError, setGoalError] = useState("");
  const [responses, setResponses] = useState([]);
  const [interpretation, setInterpretation] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [answerDraft, setAnswerDraft] = useState("");
  const [selectedOption, setSelectedOption] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [answerError, setAnswerError] = useState("");
  const [status, setStatus] = useState("initial");
  const [requestError, setRequestError] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [editContext, setEditContext] = useState(null);
  const [interpretationEdit, setInterpretationEdit] = useState(null);
  const [interpretationError, setInterpretationError] = useState("");
  const [readyNotice, setReadyNotice] = useState(false);

  const goalRef = useRef(null);
  const answerRef = useRef(null);
  const completionRef = useRef(null);
  const questionHeadingRef = useRef(null);
  const reviewButtonRef = useRef(null);
  const reviewCloseRef = useRef(null);
  const interpretationInputRef = useRef(null);
  const lastRequestRef = useRef(null);

  const isBusy = status === "loading" || status === "retrying";
  const stage = status === "complete" ? 3 : goal ? 2 : 1;

  useEffect(() => {
    if (status === "awaiting" && !editContext) questionHeadingRef.current?.focus();
    if (status === "complete" && !editContext) completionRef.current?.focus();
  }, [status, currentQuestion, editContext]);

  useEffect(() => {
    if (customMode) answerRef.current?.focus();
  }, [customMode]);

  useEffect(() => {
    if (interpretationEdit) interpretationInputRef.current?.focus();
  }, [interpretationEdit]);

  async function runRequest(request, retrying = false) {
    const exactRequest = {
      goal: request.goal,
      responses: request.responses,
      currentStep: request.currentStep ?? request.responses.length,
    };
    lastRequestRef.current = exactRequest;
    setRequestError("");
    setStatus(retrying ? "retrying" : "loading");

    try {
      const result = await questionProvider(exactRequest);
      const applicableKeys = result.applicableResponseKeys;
      const applicableResponses = Array.isArray(applicableKeys)
        ? exactRequest.responses.filter((response) => applicableKeys.includes(response.questionKey))
        : exactRequest.responses;

      setGoal(exactRequest.goal);
      setGoalDraft(exactRequest.goal);
      setResponses(applicableResponses);
      setInterpretation(result.interpretation);

      if (result.type === "question") {
        setCurrentQuestion(result.question);
        setAnswerDraft("");
        setSelectedOption("");
        setCustomMode(false);
        setStatus("awaiting");
        return;
      }

      setCurrentQuestion(null);
      setStatus("complete");
    } catch (error) {
      setRequestError(error?.message || "That thought got away from us. Your answer is still right here.");
      setStatus("failed");
    }
  }

  function handleGoalSubmit(event) {
    event.preventDefault();
    const error = validateGoal(goalDraft);

    if (error) {
      setGoalError(error);
      goalRef.current?.focus();
      return;
    }

    const submittedGoal = goalDraft.trim();
    setGoalError("");
    setGoal(submittedGoal);
    runRequest({ goal: submittedGoal, responses: [], currentStep: 0 });
  }

  function selectOption(option) {
    setSelectedOption(option.value);
    setAnswerDraft(option.label);
    setCustomMode(false);
    setAnswerError("");
  }

  function showCustomAnswer() {
    if (selectedOption) setAnswerDraft("");
    setSelectedOption("");
    setCustomMode(true);
    setAnswerError("");
  }

  function buildCurrentResponse() {
    return {
      questionKey: currentQuestion.key,
      question: currentQuestion.prompt,
      answer: answerDraft.trim(),
      choice: selectedOption || null,
      questionDefinition: currentQuestion,
    };
  }

  function handleAnswerSubmit(event) {
    event.preventDefault();

    if (!answerDraft.trim()) {
      setAnswerError("Choose an option or say it your way.");
      if (customMode) answerRef.current?.focus();
      return;
    }

    setAnswerError("");
    const nextResponses = [...responses, buildCurrentResponse()];
    runRequest({ goal, responses: nextResponses, currentStep: nextResponses.length });
  }

  function handleRetry() {
    if (lastRequestRef.current) runRequest(lastRequestRef.current, true);
  }

  function beginGoalEdit() {
    setGoalDraft(goal);
    setGoalError("");
    setEditContext({ type: "goal" });
    setReadyNotice(false);
    setReviewOpen(false);
    window.setTimeout(() => goalRef.current?.focus(), 0);
  }

  function beginResponseEdit(response) {
    const question = response.questionDefinition || {
      key: response.questionKey,
      prompt: response.question,
      hint: "Update this answer in your own words.",
      options: [],
    };
    setAnswerDraft(response.answer);
    setSelectedOption(response.choice || "");
    setCustomMode(!response.choice);
    setAnswerError("");
    setEditContext({ type: "response", question, response, draft: { answerDraft, selectedOption, customMode }, returnStatus: status });
    setReadyNotice(false);
    setReviewOpen(false);
  }

  function saveGoalEdit(event) {
    event.preventDefault();
    const error = validateGoal(goalDraft);

    if (error) {
      setGoalError(error);
      return;
    }

    const editedGoal = goalDraft.trim();
    setEditContext(null);
    runRequest({ goal: editedGoal, responses, currentStep: responses.length });
  }

  function saveResponseEdit(event) {
    event.preventDefault();

    if (!answerDraft.trim()) {
      setAnswerError("Choose an option or say it your way.");
      return;
    }

    const updatedResponses = responses.map((item) =>
      item.questionKey === editContext.response.questionKey
        ? { ...item, answer: answerDraft.trim(), choice: selectedOption || null }
        : item,
    );
    const shouldReinterpret = editContext.returnStatus === "complete";
    finishEdit();

    if (shouldReinterpret) {
      runRequest({ goal, responses: updatedResponses, currentStep: updatedResponses.length });
    } else {
      setResponses(updatedResponses);
    }
  }

  function cancelEdit() {
    finishEdit();
    setGoalError("");
    setAnswerError("");
  }

  function finishEdit() {
    if (editContext?.draft) {
      setAnswerDraft(editContext.draft.answerDraft);
      setSelectedOption(editContext.draft.selectedOption);
      setCustomMode(editContext.draft.customMode);
    }
    setEditContext(null);
  }

  function closeReview() {
    setReviewOpen(false);
    reviewButtonRef.current?.focus();
  }

  function beginInterpretationEdit(field) {
    const value = field.key === "constraints"
      ? (interpretation.constraints || []).join("\n")
      : interpretation[field.key] || "";
    setInterpretationError("");
    setInterpretationEdit({ ...field, value });
    setReadyNotice(false);
  }

  function saveInterpretationEdit(event) {
    event.preventDefault();
    const value = interpretationEdit.value.trim();

    if (interpretationEdit.required && !value) {
      setInterpretationError(`${interpretationEdit.label} can’t be empty.`);
      return;
    }

    setInterpretation((current) => ({
      ...current,
      [interpretationEdit.key]: interpretationEdit.key === "constraints"
        ? interpretationEdit.value.split("\n").map((item) => item.trim()).filter(Boolean)
        : value || null,
    }));
    setInterpretationEdit(null);
    setInterpretationError("");
  }

  function displayInterpretationValue(field) {
    const value = interpretation?.[field.key];
    if (field.key === "constraints") return value?.length ? value.join("; ") : "Not specified";
    return value || "Not specified";
  }

  const expression = isBusy
    ? "thinking"
    : status === "complete"
      ? "excited"
      : status === "failed"
        ? "encourage"
        : "curious";

  return (
    <div className="playground-onboarding">
      <header className="onboarding-topbar">
        <Link className="wordmark" href="/" aria-label="IJE home">
          IJE<span className="wordmark-dot">.</span>
        </Link>
        <Progress stage={stage} />
        {goal ? (
          <button
            className="review-trigger"
            type="button"
            ref={reviewButtonRef}
            disabled={isBusy || Boolean(editContext)}
            onClick={() => setReviewOpen(true)}
          >
            Review answers <CaretDownIcon size={15} aria-hidden="true" />
          </button>
        ) : (
          <span className="session-note">Not saved yet</span>
        )}
      </header>

      <main className="single-question-shell">
        {editContext?.type === "goal" ? (
          <section className="question-stage" aria-labelledby="edit-goal-title">
            <IjeCompanion expression="curious" />
            <p className="prompt-kicker">Tune your spark</p>
            <h1 id="edit-goal-title">How would you say it now?</h1>
            <form className="single-question-form" onSubmit={saveGoalEdit} noValidate>
              <label className="sr-only" htmlFor="edit-goal">Edit your learning goal</label>
              <textarea
                id="edit-goal"
                ref={goalRef}
                value={goalDraft}
                onChange={(event) => {
                  setGoalDraft(event.target.value);
                  if (goalError) setGoalError("");
                }}
                rows={4}
                maxLength={MAX_GOAL_LENGTH}
                aria-invalid={Boolean(goalError)}
              />
              {goalError ? <p className="field-error" role="alert">{goalError}</p> : null}
              <div className="question-actions">
                <button className="secondary-button" type="button" onClick={cancelEdit}>Cancel</button>
                <button className="primary-button" type="submit">Save answer <CheckIcon size={18} aria-hidden="true" /></button>
              </div>
            </form>
          </section>
        ) : editContext?.type === "response" ? (
          <section className="question-stage" aria-labelledby="edit-answer-title">
            <IjeCompanion expression="curious" />
            <p className="prompt-kicker">Update your answer</p>
            <h1 id="edit-answer-title">{editContext.question.prompt}</h1>
            <p className="question-hint">{editContext.question.hint}</p>
            <form className="single-question-form" onSubmit={saveResponseEdit} noValidate>
              <ChoiceAnswer
                question={editContext.question}
                answerDraft={answerDraft}
                answerError={answerError}
                customMode={customMode}
                selectedOption={selectedOption}
                answerRef={answerRef}
                onAnswerChange={(value) => {
                  setAnswerDraft(value);
                  setAnswerError("");
                }}
                onCustom={showCustomAnswer}
                onSelect={selectOption}
              />
              <div className="question-actions">
                <button className="secondary-button" type="button" onClick={cancelEdit}>Cancel</button>
                <button className="primary-button" type="submit">Save answer <CheckIcon size={18} aria-hidden="true" /></button>
              </div>
            </form>
          </section>
        ) : isBusy ? (
          <section className="question-stage loading-stage" aria-live="polite" aria-busy="true">
            <IjeCompanion expression="thinking" />
            <p className="prompt-kicker">One moment</p>
            <h1>{status === "retrying" ? "Let’s catch that thought again…" : "Finding the next useful question…"}</h1>
            <div className="thinking-line" role="status">
              <span /><span /><span />
            </div>
          </section>
        ) : status === "initial" || (status === "failed" && !currentQuestion) ? (
          <section className="question-stage" aria-labelledby="goal-question">
            <IjeCompanion expression={status === "failed" ? "encourage" : "curious"} />
            <p className="prompt-kicker">Start with the spark</p>
            <h1 id="goal-question">What do you want to make possible?</h1>
            <p className="question-hint">Write it naturally. It doesn’t need to sound like a perfect goal.</p>
            {requestError ? (
              <div className="friendly-error" role="alert">
                <p>{requestError}</p>
                <button type="button" onClick={handleRetry}>Try again</button>
              </div>
            ) : null}
            <form className="single-question-form" onSubmit={handleGoalSubmit} noValidate>
              <label className="sr-only" htmlFor="learning-goal">Your learning goal</label>
              <textarea
                id="learning-goal"
                ref={goalRef}
                value={goalDraft}
                onChange={(event) => {
                  setGoalDraft(event.target.value);
                  if (goalError) setGoalError("");
                }}
                placeholder="I want to learn enough animation to bring my stories to life…"
                rows={4}
                maxLength={MAX_GOAL_LENGTH}
                aria-describedby="goal-hint goal-error"
                aria-invalid={Boolean(goalError)}
              />
              <div className="field-meta" id="goal-hint">
                <span>Messy ideas welcome.</span>
                <span>{MAX_GOAL_LENGTH - goalDraft.length} characters left</span>
              </div>
              {goalError ? <p className="field-error" id="goal-error" role="alert">{goalError}</p> : null}
              <div className="question-actions question-actions-end">
                <button className="primary-button" type="submit">That’s the spark <ArrowRightIcon size={18} aria-hidden="true" /></button>
              </div>
            </form>
          </section>
        ) : (status === "awaiting" || status === "failed") && currentQuestion ? (
          <section className="question-stage" aria-labelledby="current-question">
            <IjeCompanion expression={expression} />
            <p className="prompt-kicker">A little context</p>
            <h1 id="current-question" ref={questionHeadingRef} tabIndex={-1}>{currentQuestion.prompt}</h1>
            <p className="question-hint">{currentQuestion.hint}</p>
            {requestError ? (
              <div className="friendly-error" role="alert">
                <p>{requestError}</p>
                <button type="button" onClick={handleRetry}>Try again</button>
              </div>
            ) : null}
            <form className="single-question-form" onSubmit={handleAnswerSubmit} noValidate>
              <ChoiceAnswer
                question={currentQuestion}
                answerDraft={answerDraft}
                answerError={answerError}
                customMode={customMode}
                selectedOption={selectedOption}
                answerRef={answerRef}
                onAnswerChange={(value) => {
                  setAnswerDraft(value);
                  setAnswerError("");
                }}
                onCustom={showCustomAnswer}
                onSelect={selectOption}
              />
              <div className="question-actions question-actions-end">
                <button className="primary-button" type="submit">Keep going <ArrowRightIcon size={18} aria-hidden="true" /></button>
              </div>
            </form>
          </section>
        ) : status === "complete" ? (
          <section className="question-stage summary-stage" aria-labelledby="summary-title">
            <IjeCompanion expression="excited" />
            <p className="prompt-kicker">Ready when you are</p>
            <h1 id="summary-title" ref={completionRef} tabIndex={-1}>Your game plan has a direction.</h1>
            <p className="question-hint">Here’s how IJE understands your goal. Tune anything that doesn’t sound like you.</p>
            <dl className="playful-summary interpretation-summary">
              <div className="summary-goal-row">
                <dt>Your spark</dt>
                <dd>{goal}</dd>
                <button type="button" onClick={beginGoalEdit} aria-label="Edit your spark"><PencilSimpleIcon size={16} aria-hidden="true" /> Edit</button>
              </div>
              {interpretation ? INTERPRETATION_FIELDS.map((field) => (
                <div key={field.key} className={interpretationEdit?.key === field.key ? "summary-editing" : undefined}>
                  <dt>{field.label}</dt>
                  {interpretationEdit?.key === field.key ? (
                    <dd>
                      <form className="interpretation-edit-form" onSubmit={saveInterpretationEdit} noValidate>
                        <label className="sr-only" htmlFor={`interpretation-${field.key}`}>Edit {field.label}</label>
                        {field.multiline ? (
                          <textarea
                            id={`interpretation-${field.key}`}
                            ref={interpretationInputRef}
                            rows={3}
                            maxLength={MAX_ANSWER_LENGTH}
                            value={interpretationEdit.value}
                            onChange={(event) => {
                              setInterpretationEdit((current) => ({ ...current, value: event.target.value }));
                              setInterpretationError("");
                            }}
                            aria-invalid={Boolean(interpretationError)}
                          />
                        ) : (
                          <input
                            id={`interpretation-${field.key}`}
                            ref={interpretationInputRef}
                            type={field.type || "text"}
                            maxLength={MAX_ANSWER_LENGTH}
                            value={interpretationEdit.value}
                            onChange={(event) => {
                              setInterpretationEdit((current) => ({ ...current, value: event.target.value }));
                              setInterpretationError("");
                            }}
                            aria-invalid={Boolean(interpretationError)}
                          />
                        )}
                        {interpretationError ? <p className="field-error" role="alert">{interpretationError}</p> : null}
                        <div className="interpretation-edit-actions">
                          <button type="button" onClick={() => setInterpretationEdit(null)}>Cancel</button>
                          <button type="submit">Save</button>
                        </div>
                      </form>
                    </dd>
                  ) : (
                    <>
                      <dd>{displayInterpretationValue(field)}</dd>
                      <button type="button" onClick={() => beginInterpretationEdit(field)} aria-label={`Edit ${field.label}`}><PencilSimpleIcon size={16} aria-hidden="true" /> Edit</button>
                    </>
                  )}
                </div>
              )) : null}
            </dl>
            <button
              className="game-plan-button"
              type="button"
              onClick={() => setReadyNotice(true)}
              disabled={readyNotice}
            >
              {readyNotice ? "Direction ready" : "Let’s make your game plan"}
              <ArrowUpRightIcon size={20} aria-hidden="true" />
            </button>
            {readyNotice ? (
              <p className="ready-notice" role="status">
                Your direction is ready. Game-plan generation is the next stage of the MVP.
              </p>
            ) : null}
          </section>
        ) : null}
      </main>

      <p className="onboarding-footnote">Your answers stay in this browser session for now.</p>

      <Dialog.Root open={reviewOpen} onOpenChange={setReviewOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="review-backdrop" />
          <Dialog.Content className="review-sheet" onOpenAutoFocus={(event) => { event.preventDefault(); reviewCloseRef.current?.focus(); }} onCloseAutoFocus={(event) => { event.preventDefault(); if (!editContext) reviewButtonRef.current?.focus(); }}>
            <div className="review-sheet-heading">
              <div>
                <p className="prompt-kicker">Your conversation</p>
                <Dialog.Title>Review your answers</Dialog.Title>
              </div>
              <Dialog.Close className="close-review" ref={reviewCloseRef} aria-label="Close answer review"><XIcon size={20} aria-hidden="true" /></Dialog.Close>
            </div>
            <Dialog.Description className="review-description">A little fine-tuning? You can change any answer.</Dialog.Description>
            <div className="review-list">
              <article>
                <p>Your spark</p>
                <h3>{goal}</h3>
                <button type="button" onClick={beginGoalEdit}><PencilSimpleIcon size={16} aria-hidden="true" /> Edit answer</button>
              </article>
              {responses.map((response) => (
                <article key={response.questionKey}>
                  <p>{response.question}</p>
                  <h3>{response.answer}</h3>
                  <button type="button" onClick={() => beginResponseEdit(response)}><PencilSimpleIcon size={16} aria-hidden="true" /> Edit answer</button>
                </article>
              ))}
            </div>
            <button className="secondary-button review-done" type="button" onClick={closeReview}>Looks good</button>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export { MAX_GOAL_LENGTH, MIN_GOAL_LENGTH, validateGoal };
