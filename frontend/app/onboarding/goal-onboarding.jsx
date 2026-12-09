"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowRightIcon, ArrowUpRightIcon, CaretDownIcon, CheckIcon, PencilSimpleIcon, XIcon } from "../components/icons";

import IjeCompanion from "../components/ije-companion";
import ThemeSelect from "../components/theme-select";
import AuthDialog from "./auth-dialog";
import { getCurrentUser, signOut } from "./auth-client";
import { clearBrowserDraft, loadBrowserDraft, saveBrowserDraft } from "./browser-draft";
import { loadOnboardingSession, saveOnboardingSession } from "./onboarding-session-provider";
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

const DEFAULT_AUTH_PROVIDER = { getCurrentUser, signOut };
const DEFAULT_SESSION_PROVIDER = { load: loadOnboardingSession, save: saveOnboardingSession };

function createClientDraftId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (character) =>
    (Number(character) ^ (Math.random() * 16 >> (Number(character) / 4))).toString(16),
  );
}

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
  resumeGoalId = null,
  questionProvider = getNextOnboardingStep,
  authProvider = DEFAULT_AUTH_PROVIDER,
  sessionProvider = DEFAULT_SESSION_PROVIDER,
  navigate,
}) {
  const router = useRouter();
  const [goalDraft, setGoalDraft] = useState(initialGoal);
  const [goal, setGoal] = useState("");
  const [goalError, setGoalError] = useState("");
  const [responses, setResponses] = useState([]);
  const [interpretation, setInterpretation] = useState(null);
  const [missingFields, setMissingFields] = useState([]);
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
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffError, setHandoffError] = useState("");
  const [authStatus, setAuthStatus] = useState("loading");
  const [authenticatedUser, setAuthenticatedUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [saveStatus, setSaveStatus] = useState("idle");

  const goalRef = useRef(null);
  const answerRef = useRef(null);
  const completionRef = useRef(null);
  const questionHeadingRef = useRef(null);
  const reviewButtonRef = useRef(null);
  const reviewCloseRef = useRef(null);
  const interpretationInputRef = useRef(null);
  const lastRequestRef = useRef(null);
  const clientDraftIdRef = useRef(null);
  const saveQueueRef = useRef(Promise.resolve());
  const hasLocalActivityRef = useRef(Boolean(initialGoal));
  const pendingGamePlanRef = useRef(false);

  const isBusy = status === "loading" || status === "retrying";
  const stage = status === "complete" ? 3 : goal ? 2 : 1;

  function openPlanReview(goalId) {
    const href = `/journey/review?goal=${encodeURIComponent(goalId)}&start=1`;
    if (navigate) navigate(href);
    else router.push(href);
  }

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

  useEffect(() => {
    let active = true;
    async function restoreAuthenticatedSession() {
      let currentUser = null;
      try {
        currentUser = await authProvider.getCurrentUser();
        if (!active) return;
      } catch {
        if (!active) return;
      }

      if (!currentUser) {
        setAuthStatus("anonymous");
        if (!initialGoal && !hasLocalActivityRef.current) {
          const browserDraft = loadBrowserDraft();
          if (browserDraft) {
            hasLocalActivityRef.current = true;
            restoreSnapshot(browserDraft);
          }
        }
        return;
      }

      setAuthenticatedUser(currentUser);
      setAuthStatus("authenticated");
      if (hasLocalActivityRef.current) return;
      try {
        const saved = await sessionProvider.load(resumeGoalId);
        if (!active || !saved) return;
        restoreSnapshot(saved);
      } catch {
        if (active) setSaveStatus("failed");
      }
    }
    restoreAuthenticatedSession();
    return () => { active = false; };
  }, [authProvider, initialGoal, resumeGoalId, sessionProvider]);

  function restoreSnapshot(saved) {
    clientDraftIdRef.current = saved.clientDraftId;
    setGoal(saved.goal);
    setGoalDraft(saved.goal);
    setResponses(saved.responses);
    setInterpretation(saved.interpretation);
    setMissingFields(saved.missingFields || []);
    setCurrentQuestion(saved.currentQuestion);
    setAnswerDraft("");
    setSelectedOption("");
    setCustomMode(false);
    setStatus(saved.state === "complete" ? "complete" : "awaiting");
    setSaveStatus("saved");
  }

  function ensureClientDraftId() {
    if (!clientDraftIdRef.current) clientDraftIdRef.current = createClientDraftId();
    return clientDraftIdRef.current;
  }

  function currentSnapshot(overrides = {}) {
    return {
      goal,
      responses,
      interpretation,
      missingFields,
      currentQuestion,
      state: status === "complete" ? "complete" : "awaiting",
      ...overrides,
    };
  }

  function cacheSnapshot(snapshot) {
    saveBrowserDraft({
      ...snapshot,
      clientDraftId: ensureClientDraftId(),
      currentStep: snapshot.responses.length,
    });
  }

  function queueSnapshotSave(snapshot, force = false) {
    if (!snapshot.interpretation || (!force && authStatus !== "authenticated")) return Promise.resolve();
    setSaveStatus("saving");
    saveQueueRef.current = saveQueueRef.current
      .catch(() => null)
      .then(() => sessionProvider.save({
        clientDraftId: ensureClientDraftId(),
        goal: snapshot.goal,
        responses: snapshot.responses,
        currentStep: snapshot.responses.length,
        state: snapshot.state,
        interpretation: snapshot.interpretation,
        missingFields: snapshot.missingFields,
        currentQuestion: snapshot.currentQuestion,
      }))
      .then((saved) => {
        if (saved?.clientDraftId) clientDraftIdRef.current = saved.clientDraftId;
        clearBrowserDraft();
        setSaveStatus("saved");
        return saved;
      })
      .catch((error) => {
        if (error.status === 401) {
          setAuthStatus("anonymous");
          setAuthenticatedUser(null);
        }
        setSaveStatus("failed");
        throw error;
      });
    return saveQueueRef.current;
  }

  async function runRequest(request, retrying = false) {
    const providerRequest = {
      goal: request.goal,
      responses: request.responses,
      currentStep: request.currentStep ?? request.responses.length,
    };
    const filterApplicable = Boolean(request.filterApplicable);
    lastRequestRef.current = { ...providerRequest, filterApplicable };
    setRequestError("");
    setStatus(retrying ? "retrying" : "loading");

    try {
      const result = await questionProvider(providerRequest);
      const applicableKeys = result.applicableResponseKeys;
      const applicableResponses = filterApplicable && Array.isArray(applicableKeys)
        ? providerRequest.responses.filter((response) => applicableKeys.includes(response.questionKey))
        : providerRequest.responses;

      setGoal(providerRequest.goal);
      setGoalDraft(providerRequest.goal);
      setResponses(applicableResponses);
      setInterpretation(result.interpretation);
      setMissingFields(result.missingFields || []);

      if (result.type === "question") {
        if (applicableResponses.some((response) => response.questionKey === result.question.key)) {
          throw new Error("IJE repeated a question you already answered. Please try again.");
        }
        setCurrentQuestion(result.question);
        setAnswerDraft("");
        setSelectedOption("");
        setCustomMode(false);
        setStatus("awaiting");
        const snapshot = {
          goal: providerRequest.goal,
          responses: applicableResponses,
          interpretation: result.interpretation,
          missingFields: result.missingFields || [],
          currentQuestion: result.question,
          state: "awaiting",
        };
        cacheSnapshot(snapshot);
        queueSnapshotSave(snapshot).catch(() => null);
        return;
      }

      setCurrentQuestion(null);
      setStatus("complete");
      const snapshot = {
        goal: providerRequest.goal,
        responses: applicableResponses,
        interpretation: result.interpretation,
        missingFields: result.missingFields || [],
        currentQuestion: null,
        state: "complete",
      };
      cacheSnapshot(snapshot);
      queueSnapshotSave(snapshot).catch(() => null);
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
    hasLocalActivityRef.current = true;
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
    runRequest({
      goal: editedGoal,
      responses,
      currentStep: responses.length,
      filterApplicable: true,
    });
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
      const snapshot = currentSnapshot({ responses: updatedResponses });
      cacheSnapshot(snapshot);
      queueSnapshotSave(snapshot).catch(() => null);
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

    const updatedInterpretation = {
      ...interpretation,
      [interpretationEdit.key]: interpretationEdit.key === "constraints"
        ? interpretationEdit.value.split("\n").map((item) => item.trim()).filter(Boolean)
        : value || null,
    };
    setInterpretation(updatedInterpretation);
    setInterpretationEdit(null);
    setInterpretationError("");
    const snapshot = currentSnapshot({ interpretation: updatedInterpretation });
    cacheSnapshot(snapshot);
    queueSnapshotSave(snapshot).catch(() => null);
  }

  function openAuth(mode = "signin") {
    setAuthMode(mode);
    setAuthOpen(true);
  }

  async function handleAuthenticated(user) {
    setAuthenticatedUser(user);
    setAuthStatus("authenticated");
    setAuthOpen(false);

    if (goal && interpretation) {
      const saved = await queueSnapshotSave(currentSnapshot(), true);
      if (saved) clearBrowserDraft();
      if (pendingGamePlanRef.current && saved?.goalId) {
        pendingGamePlanRef.current = false;
        openPlanReview(saved.goalId);
      }
      return;
    }

    try {
      const saved = await sessionProvider.load(resumeGoalId);
      if (saved) restoreSnapshot(saved);
    } catch {
      setSaveStatus("failed");
    }
  }

  async function handleSignOut() {
    if (goal && interpretation) cacheSnapshot(currentSnapshot());
    await authProvider.signOut();
    setAuthenticatedUser(null);
    setAuthStatus("anonymous");
    setSaveStatus("idle");
    clientDraftIdRef.current = null;
  }

  async function handleGamePlan() {
    setHandoffError("");
    if (authStatus !== "authenticated") {
      pendingGamePlanRef.current = true;
      openAuth("register");
      return;
    }
    setHandoffBusy(true);
    try {
      const saved = await queueSnapshotSave(currentSnapshot(), true);
      if (!saved?.goalId) throw new Error("Your goal was saved without a plan reference. Please try again.");
      openPlanReview(saved.goalId);
    } catch (error) {
      setHandoffError(error?.message || "We couldn’t save your direction. Nothing was lost—please try again.");
    } finally {
      setHandoffBusy(false);
    }
  }

  function sessionMessage() {
    if (authStatus === "loading") return "Checking for saved progress…";
    if (authStatus !== "authenticated") return "Sign in to save this conversation and continue later.";
    if (saveStatus === "saving") return "Saving your progress…";
    if (saveStatus === "failed") return "Your progress is here, but the latest change couldn’t be saved yet.";
    return "Saved securely to your IJE account.";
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
        <div className="topbar-actions">
          <ThemeSelect />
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
          ) : null}
          {authStatus === "authenticated" ? (
            <div className="account-menu">
              <span title={authenticatedUser?.email}>{authenticatedUser?.first_name || authenticatedUser?.email}</span>
              <button type="button" onClick={handleSignOut}>Sign out</button>
            </div>
          ) : authStatus === "loading" ? (
            <span className="session-note">Checking session…</span>
          ) : (
            <button className="session-sign-in" type="button" onClick={() => openAuth("signin")}>Sign in</button>
          )}
        </div>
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
            <p className="prompt-kicker">Your spark</p>
            <h1>{status === "retrying" ? "Let’s catch that thought again…" : "Finding the next useful question…"}</h1>
            <p className="question-hint">{goal || goalDraft}</p>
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
            <p className="prompt-kicker">{interpretation?.skillArea || "Your spark"}</p>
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
            {authStatus !== "authenticated" ? (
              <aside className="completion-account-card" aria-labelledby="save-direction-title">
                <div>
                  <p className="prompt-kicker">Keep your direction</p>
                  <h2 id="save-direction-title">Save this goal before the next step.</h2>
                  <p>Create an account to keep your answers and continue from any visit—or sign in if you already have one.</p>
                </div>
                <div className="completion-account-actions">
                  <button className="primary-button" type="button" onClick={() => openAuth("register")}>Create account and save</button>
                  <button className="auth-mode-toggle" type="button" onClick={() => openAuth("signin")}>I already have an account</button>
                </div>
              </aside>
            ) : null}
            <button
              className="game-plan-button"
              type="button"
              onClick={handleGamePlan}
              disabled={handoffBusy || authStatus === "loading"}
            >
              {handoffBusy ? "Saving your direction…" : authStatus === "loading" ? "Checking your account…" : "Let’s make your game plan"}
              <ArrowUpRightIcon size={20} aria-hidden="true" />
            </button>
            {handoffError ? <p className="ready-notice field-error" role="alert">{handoffError}</p> : null}
          </section>
        ) : null}
      </main>

      <p className="onboarding-footnote" aria-live="polite">{sessionMessage()}</p>

      <AuthDialog
        key={authMode}
        open={authOpen}
        initialMode={authMode}
        onOpenChange={setAuthOpen}
        onAuthenticated={handleAuthenticated}
      />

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
