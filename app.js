(function () {
  "use strict";

  const STORAGE_KEY = "mgmt-practice:v2";
  const AUTO_ADVANCE_DELAY = 1000;
  const rawQuestions = window.MANAGEMENT_QUESTIONS;

  const byId = (id) => document.getElementById(id);
  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const els = {
    fatal: byId("fatalBanner"),
    navTabs: Array.from(document.querySelectorAll("[data-view-target]")),
    practiceView: byId("practiceView"),
    wrongView: byId("wrongView"),
    sheetView: byId("sheetView"),
    overallDone: byId("overallDone"),
    overallTotal: byId("overallTotal"),
    headerStat: byId("headerStat"),
    clearAllHeaderBtn: byId("clearAllHeaderBtn"),
    wrongCount: byId("wrongCount"),
    currentTypeBadge: byId("currentTypeBadge"),
    wrongModeBadge: byId("wrongModeBadge"),
    exitWrongModeBtn: byId("exitWrongModeBtn"),
    jumpToSheetBtn: byId("jumpToSheetBtn"),
    progressText: byId("progressText"),
    progressTrack: byId("progressTrack"),
    progressFill: byId("progressFill"),
    questionIndexLabel: byId("questionIndexLabel"),
    questionKindHint: byId("questionKindHint"),
    questionStem: byId("questionStem"),
    exhibitHost: byId("exhibitHost"),
    optionsHost: byId("optionsHost"),
    feedback: byId("feedback"),
    submitBtn: byId("submitBtn"),
    prevBtn: byId("prevBtn"),
    nextBtn: byId("nextBtn"),
    actionPanel: byId("actionPanel"),
    actionPanelInner: document.querySelector(".action-panel-inner"),
    wrongSummary: byId("wrongSummary"),
    clearWrongBtn: byId("clearWrongBtn"),
    wrongPracticeBar: byId("wrongPracticeBar"),
    wrongPracticeHint: byId("wrongPracticeHint"),
    startWrongPracticeBtn: byId("startWrongPracticeBtn"),
    wrongEmpty: byId("wrongEmpty"),
    wrongList: byId("wrongList"),
    goPracticeFromEmpty: byId("goPracticeFromEmpty"),
    summaryDone: byId("summaryDone"),
    summaryCorrect: byId("summaryCorrect"),
    summaryWrong: byId("summaryWrong"),
    summaryWrongBook: byId("summaryWrongBook"),
    singleGrid: byId("singleGrid"),
    multiGrid: byId("multiGrid"),
    resetAllBtn: byId("resetAllBtn"),
    toast: byId("toast"),
    toastMessage: byId("toastMessage"),
    toastAction: byId("toastAction"),
    confirmOverlay: byId("confirmOverlay"),
    confirmTitle: byId("confirmTitle"),
    confirmMessage: byId("confirmMessage"),
    confirmCancelBtn: byId("confirmCancelBtn"),
    confirmOkBtn: byId("confirmOkBtn"),
    wrongTitle: byId("wrongTitle"),
    sheetTitle: byId("sheetTitle"),
  };

  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    els.fatal.hidden = false;
    els.practiceView.hidden = true;
    els.navTabs.forEach((tab) => {
      tab.disabled = true;
    });
    return;
  }

  const questions = Array.from(rawQuestions);
  const questionMap = new Map(questions.map((question) => [question.id, question]));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let memoryPayload = null;
  let storageAvailable = true;
  let toastTimer = null;
  let toastCallback = null;
  let pendingConfirm = null;
  let focusBeforeModal = null;
  let autoAdvanceTimer = null;
  let autoAdvancePendingId = null;

  function defaultState() {
    return {
      version: 2,
      currentId: questions[0].id,
      currentView: "practice",
      practiceMode: "all",
      responses: {},
      wrongBook: [],
    };
  }

  function normalizeSelection(question, selected) {
    if (!Array.isArray(selected)) return [];
    const chosen = new Set(selected);
    return question.options
      .map((option) => option.letter)
      .filter((letter) => chosen.has(letter));
  }

  function isExactAnswer(question, selected) {
    return question.answer.length === selected.length &&
      question.answer.every((letter, index) => letter === selected[index]);
  }

  function sanitizeState(raw) {
    const clean = defaultState();
    if (!raw || typeof raw !== "object") return clean;

    if (typeof raw.currentId === "string" && questionMap.has(raw.currentId)) {
      clean.currentId = raw.currentId;
    }
    if (raw.currentView === "wrong") {
      clean.currentView = "wrong";
    } else if (["practice", "sheet"].includes(raw.currentView)) {
      clean.currentView = "practice";
    }
    if (["all", "wrong"].includes(raw.practiceMode)) {
      clean.practiceMode = raw.practiceMode;
    }

    if (raw.responses && typeof raw.responses === "object") {
      Object.keys(raw.responses).forEach((id) => {
        const question = questionMap.get(id);
        const saved = raw.responses[id];
        if (!question || !saved || typeof saved !== "object") return;
        const selected = normalizeSelection(question, saved.selected);
        if (selected.length === 0) return;
        if (saved.submitted === true) {
          clean.responses[id] = {
            selected,
            submitted: true,
            correct: isExactAnswer(question, selected),
            at: Number.isFinite(Number(saved.at)) ? Number(saved.at) : 0,
          };
        } else if (question.kind === "multiple") {
          clean.responses[id] = { selected, submitted: false };
        }
      });
    }

    if (Array.isArray(raw.wrongBook)) {
      const seen = new Set();
      raw.wrongBook.forEach((saved) => {
        if (!saved || typeof saved !== "object" || seen.has(saved.id)) return;
        const question = questionMap.get(saved.id);
        if (!question) return;
        const selected = normalizeSelection(question, saved.selected);
        if (selected.length === 0) return;
        seen.add(saved.id);
        clean.wrongBook.push({
          id: saved.id,
          selected,
          at: Number.isFinite(Number(saved.at)) ? Number(saved.at) : 0,
        });
      });
    }

    if (clean.practiceMode === "wrong") {
      const wrongIds = clean.wrongBook.map((item) => item.id);
      if (wrongIds.length === 0) {
        clean.practiceMode = "all";
      } else if (!wrongIds.includes(clean.currentId)) {
        clean.currentId = wrongIds[0];
      }
    }

    return clean;
  }

  function readStoredPayload() {
    if (!storageAvailable) return memoryPayload;
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageAvailable = false;
      return memoryPayload;
    }
  }

  function loadState() {
    const payload = readStoredPayload();
    if (!payload) return defaultState();
    try {
      return sanitizeState(JSON.parse(payload));
    } catch (error) {
      return defaultState();
    }
  }

  let state = loadState();

  function persist() {
    memoryPayload = JSON.stringify(state);
    if (storageAvailable) {
      try {
        window.localStorage.setItem(STORAGE_KEY, memoryPayload);
      } catch (error) {
        storageAvailable = false;
      }
    }
    updateHeaderStats();
  }

  function currentQuestion() {
    return questionMap.get(state.currentId) || questions[0];
  }

  function practiceQueue() {
    if (state.practiceMode !== "wrong") return questions;
    const wrongQuestions = state.wrongBook
      .map((item) => questionMap.get(item.id))
      .filter(Boolean);
    return wrongQuestions.length > 0 ? wrongQuestions : questions;
  }

  function currentPosition() {
    const index = practiceQueue().findIndex((question) => question.id === state.currentId);
    return index >= 0 ? index : 0;
  }

  function normalizePracticeContext() {
    if (state.practiceMode !== "wrong") return;
    const wrongIds = state.wrongBook.map((item) => item.id);
    if (wrongIds.length === 0) {
      state.practiceMode = "all";
      return;
    }
    if (!wrongIds.includes(state.currentId)) state.currentId = wrongIds[0];
  }

  function formatLetters(letters) {
    return letters && letters.length ? letters.join("、") : "未选择";
  }

  function typeLabel(kind) {
    return kind === "single" ? "单项选择题" : "多项选择题";
  }

  function scrollToTop(smooth) {
    const behavior = smooth && !reduceMotion.matches ? "smooth" : "auto";
    try {
      window.scrollTo({ top: 0, behavior });
    } catch (error) {
      window.scrollTo(0, 0);
    }
  }

  function cancelAutoAdvance() {
    if (autoAdvanceTimer) window.clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
    autoAdvancePendingId = null;
  }

  function scheduleAutoAdvance(questionId) {
    cancelAutoAdvance();
    autoAdvancePendingId = questionId;
    autoAdvanceTimer = window.setTimeout(() => {
      autoAdvanceTimer = null;
      autoAdvancePendingId = null;
      if (state.currentView !== "practice" || state.currentId !== questionId) return;
      goRelative(1);
    }, AUTO_ADVANCE_DELAY);
  }

  function updateHeaderStats() {
    const completed = Object.values(state.responses).filter((response) => response.submitted).length;
    els.overallDone.textContent = String(completed);
    els.overallTotal.textContent = String(questions.length);
    els.headerStat.setAttribute("aria-label", `已完成 ${completed} 题，共 ${questions.length} 题`);

    const wrongCount = state.wrongBook.length;
    els.wrongCount.textContent = String(wrongCount);
    els.wrongCount.hidden = wrongCount === 0;
  }

  function appendOptionTag(button, text) {
    if (!text) return;
    button.appendChild(make("span", "option-tag", text));
  }

  function renderExhibit(host, question) {
    host.replaceChildren();
    if (!question.exhibit) return;

    const wrap = make("div", "exhibit-wrap");
    wrap.appendChild(make("p", "exhibit-caption", "请结合下表作答"));

    const table = make("table", "exhibit-table");
    table.setAttribute("aria-label", "方案比较表");

    const widths = ["14%", "19%", "48%", "19%"];
    const colgroup = document.createElement("colgroup");
    widths.forEach((width) => {
      const col = document.createElement("col");
      col.style.width = width;
      colgroup.appendChild(col);
    });
    table.appendChild(colgroup);

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");
    question.exhibit.headers.forEach((header) => {
      const cell = make("th", "", header);
      cell.scope = "col";
      headerRow.appendChild(cell);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    question.exhibit.rows.forEach((row) => {
      const tr = document.createElement("tr");
      row.forEach((value) => {
        tr.appendChild(make("td", "", value));
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    host.appendChild(wrap);
  }

  function renderFeedback(question, response) {
    const feedback = els.feedback;
    feedback.replaceChildren();
    feedback.hidden = false;
    feedback.className = `feedback ${response.correct ? "is-correct" : "is-wrong"}`;

    const head = make("div", "feedback-head");
    head.appendChild(make("span", "feedback-icon", response.correct ? "✓" : "×"));
    head.appendChild(make("p", "feedback-title", response.correct ? "回答正确" : "回答错误"));
    feedback.appendChild(head);

    const lines = make("div", "feedback-lines");

    const userLine = make("p", "feedback-line");
    userLine.appendChild(make("strong", "", "你的选择"));
    userLine.appendChild(make(
      "span",
      `answer-value ${response.correct ? "" : "is-user"}`,
      formatLetters(response.selected),
    ));
    lines.appendChild(userLine);

    const keyLine = make("p", "feedback-line");
    keyLine.appendChild(make("strong", "", "正确答案"));
    keyLine.appendChild(make("span", `answer-value ${response.correct ? "" : "is-key"}`, formatLetters(question.answer)));
    lines.appendChild(keyLine);
    feedback.appendChild(lines);

    const isCollected = state.wrongBook.some((item) => item.id === question.id);
    const currentQueue = practiceQueue();
    const isLast = currentPosition() >= currentQueue.length - 1;
    const isAdvancing = autoAdvancePendingId === question.id && !isLast;
    let note = "";
    if (!response.correct) {
      note = isCollected
        ? "已自动收录到错题集；同一道题不会重复添加，本次错选已更新。"
        : "本题已从错题集移出；再次答错后会重新收录。";
    } else if (isAdvancing) {
      note = state.practiceMode === "wrong"
        ? "回答正确，即将自动进入下一道错题…"
        : "回答正确，即将自动进入下一题…";
    } else if (isLast) {
      note = state.practiceMode === "wrong"
        ? "回答正确，已完成本轮最后一道错题。"
        : "回答正确，已完成最后一题，可在答题卡查看统计。";
    } else if (isCollected) {
      note = state.practiceMode === "wrong"
        ? "回答正确。本题仍保留在错题集中，可在错题集中确认掌握后手动移出。"
        : "回答正确。本题仍保留在错题集中，可在掌握后手动移出。";
    } else {
      note = "已掌握本题，可以继续下一题。";
    }
    feedback.appendChild(make("p", "feedback-note", note));
  }

  function renderPractice() {
    normalizePracticeContext();
    const question = currentQuestion();
    const queue = practiceQueue();
    const position = currentPosition();
    const queueLength = queue.length;
    const response = state.responses[question.id];
    const submitted = Boolean(response && response.submitted);
    const selected = response ? response.selected : [];
    const isMultiple = question.kind === "multiple";
    const isWrongMode = state.practiceMode === "wrong";

    els.currentTypeBadge.textContent = typeLabel(question.kind);
    els.currentTypeBadge.classList.toggle("is-multiple", isMultiple);
    els.wrongModeBadge.hidden = !isWrongMode;
    els.exitWrongModeBtn.hidden = !isWrongMode;
    els.progressText.textContent = isWrongMode
      ? `错题 ${position + 1} / ${queueLength}`
      : `第 ${position + 1} / ${questions.length} 题`;
    els.progressTrack.setAttribute("aria-label", isWrongMode ? "错题专项练习进度" : "总体刷题进度");
    els.progressTrack.classList.toggle("is-wrong-mode", isWrongMode);
    els.progressTrack.setAttribute("aria-valuemax", String(queueLength));
    els.progressTrack.setAttribute("aria-valuenow", String(position + 1));
    els.progressFill.style.width = `${((position + 1) / queueLength) * 100}%`;

    els.questionIndexLabel.textContent = isWrongMode
      ? `错题 ${String(position + 1).padStart(2, "0")}`
      : `题目 ${String(position + 1).padStart(3, "0")}`;
    els.questionKindHint.textContent = isMultiple
      ? "多选 · 选出全部正确选项，少选、多选、错选均判错"
      : "单选 · 点击选项立即判题";
    els.questionStem.textContent = question.stem;
    els.optionsHost.setAttribute("aria-label", `${typeLabel(question.kind)}选项`);
    renderExhibit(els.exhibitHost, question);

    const fragment = document.createDocumentFragment();
    question.options.forEach((option) => {
      const chosen = selected.includes(option.letter);
      const isKey = question.answer.includes(option.letter);
      const button = make("button", "option");
      button.type = "button";
      button.dataset.letter = option.letter;
      button.classList.toggle("is-selected", !submitted && chosen);
      button.setAttribute("aria-pressed", chosen ? "true" : "false");

      let tag = "";
      let stateDescription = "";
      if (submitted) {
        button.classList.add("is-locked");
        button.setAttribute("aria-disabled", "true");
        if (chosen && isKey) {
          button.classList.add("is-correct");
          tag = "你选对了";
          stateDescription = "你选择了，正确";
        } else if (isKey) {
          button.classList.add("is-correct");
          tag = "正确答案";
          stateDescription = "正确答案，未选择";
        } else if (chosen) {
          button.classList.add("is-wrong");
          tag = "错选";
          stateDescription = "你的错选";
        } else {
          button.classList.add("is-muted");
          stateDescription = "未选择";
        }
      } else if (chosen) {
        tag = "已选";
        stateDescription = "已选择";
      } else {
        stateDescription = "未选择";
      }

      button.setAttribute(
        "aria-label",
        `${option.letter}，${option.text}，${stateDescription}`,
      );
      button.appendChild(make("span", "option-letter", option.letter));
      button.appendChild(make("span", "option-copy", option.text));
      appendOptionTag(button, tag);
      button.addEventListener("click", () => chooseOption(option.letter));
      fragment.appendChild(button);
    });
    els.optionsHost.replaceChildren(fragment);

    if (submitted) {
      renderFeedback(question, response);
    } else {
      els.feedback.hidden = true;
      els.feedback.replaceChildren();
      els.feedback.className = "feedback";
    }

    const isAutoAdvancing = submitted && response.correct &&
      autoAdvancePendingId === question.id && position < queueLength - 1;
    const hideSubmit = question.kind === "single" && (!submitted || isAutoAdvancing);
    els.submitBtn.hidden = hideSubmit;
    els.actionPanelInner.classList.toggle("is-nav-only", hideSubmit);
    if (!hideSubmit) {
      els.submitBtn.textContent = isAutoAdvancing
        ? "即将进入下一题…"
        : submitted ? "再做一次" : "提交答案";
      els.submitBtn.disabled = isAutoAdvancing || (!submitted && selected.length === 0);
    }
    els.prevBtn.disabled = position === 0;
    els.nextBtn.disabled = position === queueLength - 1;
    renderSheet();
  }

  function revealFeedbackAboveActionPanel() {
    window.requestAnimationFrame(() => {
      if (els.feedback.hidden) return;
      const feedbackRect = els.feedback.getBoundingClientRect();
      const panelTop = els.actionPanel.getBoundingClientRect().top;
      const visibleBottom = Math.min(window.innerHeight, panelTop) - 14;
      const hiddenBy = feedbackRect.bottom - visibleBottom;
      if (hiddenBy > 0) {
        window.scrollBy({
          top: hiddenBy,
          behavior: reduceMotion.matches ? "auto" : "smooth",
        });
      }
    });
  }

  function chooseOption(letter) {
    if (state.currentView !== "practice") return;
    hideToast();
    cancelAutoAdvance();
    const question = currentQuestion();
    const existing = state.responses[question.id];
    if (existing && existing.submitted) return;
    if (!question.options.some((option) => option.letter === letter)) return;

    if (question.kind === "single") {
      commitSubmission(question, [letter]);
      return;
    }

    let selected = existing ? [...existing.selected] : [];
    if (selected.includes(letter)) {
      selected = selected.filter((item) => item !== letter);
    } else {
      selected.push(letter);
    }
    selected = normalizeSelection(question, selected);

    if (selected.length === 0) {
      delete state.responses[question.id];
    } else {
      state.responses[question.id] = { selected, submitted: false };
    }
    persist();
    renderPractice();

    const refocused = els.optionsHost.querySelector(`[data-letter="${letter}"]`);
    if (refocused) refocused.focus({ preventScroll: true });
  }

  function commitSubmission(question, chosen) {
    cancelAutoAdvance();
    const selected = normalizeSelection(question, chosen);
    if (selected.length === 0) return;
    const correct = isExactAnswer(question, selected);
    const now = Date.now();
    state.responses[question.id] = { selected, submitted: true, correct, at: now };

    if (!correct) {
      const oldIndex = state.wrongBook.findIndex((item) => item.id === question.id);
      const updatedEntry = { id: question.id, selected: [...selected], at: now };
      if (oldIndex >= 0 && state.practiceMode === "wrong") {
        // Keep the wrong-only queue stable while the user is practising it.
        state.wrongBook[oldIndex] = updatedEntry;
      } else {
        if (oldIndex >= 0) state.wrongBook.splice(oldIndex, 1);
        state.wrongBook.unshift(updatedEntry);
      }
    }

    persist();
    if (correct) {
      const queue = practiceQueue();
      const position = queue.findIndex((item) => item.id === question.id);
      if (position >= 0 && position < queue.length - 1) scheduleAutoAdvance(question.id);
    }
    renderPractice();
    revealFeedbackAboveActionPanel();
    const nextFocus = els.nextBtn.disabled ? els.submitBtn : els.nextBtn;
    nextFocus.focus({ preventScroll: true });
  }

  function submitCurrent() {
    if (state.currentView !== "practice") return;
    const question = currentQuestion();
    const response = state.responses[question.id];
    if (!response || response.submitted || response.selected.length === 0) return;
    commitSubmission(question, response.selected);
  }

  function retryCurrent() {
    cancelAutoAdvance();
    const question = currentQuestion();
    delete state.responses[question.id];
    persist();
    renderPractice();
    els.questionStem.focus({ preventScroll: true });
  }

  function handleSubmitButton() {
    const response = state.responses[currentQuestion().id];
    if (response && response.submitted) {
      retryCurrent();
    } else {
      submitCurrent();
    }
  }

  function goRelative(offset, smooth = true) {
    cancelAutoAdvance();
    const queue = practiceQueue();
    const next = currentPosition() + offset;
    if (next < 0 || next >= queue.length) return;
    state.currentId = queue[next].id;
    persist();
    renderPractice();
    scrollToTop(smooth);
    els.questionStem.focus({ preventScroll: true });
  }

  function createAnswerCell(question, position) {
    const response = state.responses[question.id];
    const button = make("button", "answer-cell", String(position + 1));
    button.type = "button";
    let status = "未作答";
    if (response && response.submitted) {
      if (response.correct) {
        button.classList.add("is-correct");
        status = "答对";
      } else {
        button.classList.add("is-wrong");
        status = "答错";
      }
    } else if (response && response.selected.length > 0) {
      button.classList.add("is-draft");
      status = "已选择，未提交";
    }
    if (question.id === state.currentId) button.classList.add("is-current");
    button.setAttribute("aria-label", `第 ${position + 1} 题，${typeLabel(question.kind)}，${status}，点击查看`);
    button.addEventListener("click", () => {
      state.currentId = question.id;
      switchView("practice");
    });
    return button;
  }

  function renderSheet() {
    const responses = Object.values(state.responses).filter((response) => response.submitted);
    const correct = responses.filter((response) => response.correct).length;
    const wrong = responses.length - correct;
    els.summaryDone.textContent = String(responses.length);
    els.summaryCorrect.textContent = String(correct);
    els.summaryWrong.textContent = String(wrong);
    els.summaryWrongBook.textContent = String(state.wrongBook.length);

    const singleFragment = document.createDocumentFragment();
    const multiFragment = document.createDocumentFragment();
    questions.forEach((question, position) => {
      const cell = createAnswerCell(question, position);
      (question.kind === "single" ? singleFragment : multiFragment).appendChild(cell);
    });
    els.singleGrid.replaceChildren(singleFragment);
    els.multiGrid.replaceChildren(multiFragment);
  }

  function answerPair(label, value, className) {
    const pair = make("span", `answer-pair ${className}`);
    pair.appendChild(make("span", "", label));
    pair.appendChild(make("strong", "", formatLetters(value)));
    return pair;
  }

  function createWrongCard(entry) {
    const question = questionMap.get(entry.id);
    const position = questions.findIndex((item) => item.id === entry.id);
    const selected = normalizeSelection(question, entry.selected);
    const card = make("article", "wrong-card");
    card.dataset.id = question.id;

    const head = make("div", "wrong-card-head");
    head.appendChild(make(
      "span",
      "wrong-card-id",
      `总题序 ${position + 1} · 原稿第 ${question.sourceLabel} 题`,
    ));
    head.appendChild(make("span", `type-badge ${question.kind === "multiple" ? "is-multiple" : ""}`, typeLabel(question.kind)));
    card.appendChild(head);
    card.appendChild(make("h3", "wrong-card-stem", question.stem));

    const exhibitHost = make("div", "exhibit-host");
    card.appendChild(exhibitHost);
    renderExhibit(exhibitHost, question);

    const options = make("div", "review-options");
    question.options.forEach((option) => {
      const isKey = question.answer.includes(option.letter);
      const chosen = selected.includes(option.letter);
      const row = make("div", "review-option");
      row.appendChild(make("span", "review-letter", option.letter));
      row.appendChild(make("span", "review-option-copy", option.text));
      let tag = "";
      if (isKey && chosen) {
        row.classList.add("is-correct");
        tag = "你选对了";
      } else if (isKey) {
        row.classList.add("is-correct");
        tag = "正确答案";
      } else if (chosen) {
        row.classList.add("is-wrong");
        tag = "错选";
      }
      if (tag) row.appendChild(make("span", "review-option-tag", tag));
      options.appendChild(row);
    });
    card.appendChild(options);

    const strip = make("div", "review-answer-strip");
    strip.appendChild(answerPair("正确答案", question.answer, "is-key"));
    strip.appendChild(answerPair("你的选择", selected, "is-user"));
    card.appendChild(strip);

    const actions = make("div", "review-actions");
    const retry = make("button", "btn btn-soft btn-small", "重做本题");
    retry.type = "button";
    retry.dataset.action = "retry";
    retry.dataset.id = question.id;
    const remove = make("button", "btn btn-danger-ghost btn-small", "移出错题集");
    remove.type = "button";
    remove.dataset.action = "remove";
    remove.dataset.id = question.id;
    actions.appendChild(retry);
    actions.appendChild(remove);
    card.appendChild(actions);

    return card;
  }

  function renderWrongBook() {
    const count = state.wrongBook.length;
    els.wrongSummary.textContent = count > 0
      ? `共 ${count} 道错题，按最近答错时间排列。`
      : "答错的题会自动收录在这里。";
    els.clearWrongBtn.disabled = count === 0;
    els.wrongEmpty.hidden = count !== 0;
    els.wrongList.hidden = count === 0;
    els.wrongPracticeBar.hidden = count === 0;
    const active = state.practiceMode === "wrong" && count > 0;
    const done = state.wrongBook.filter((item) => {
      const response = state.responses[item.id];
      return response && response.submitted;
    }).length;
    els.startWrongPracticeBtn.textContent = active ? "继续练习" : "开始练习";
    els.wrongPracticeHint.textContent = active
      ? `错题专项进行中：本轮已提交 ${done} / ${count} 题。`
      : `只练错题集里的 ${count} 道题，可逐题查看答案与解析。`;

    const fragment = document.createDocumentFragment();
    state.wrongBook.forEach((entry) => {
      if (questionMap.has(entry.id)) fragment.appendChild(createWrongCard(entry));
    });
    els.wrongList.replaceChildren(fragment);
  }

  function switchView(view, options = {}) {
    if (view === "sheet") view = "practice";
    if (!["practice", "wrong"].includes(view)) return;
    cancelAutoAdvance();
    state.currentView = view;
    persist();
    els.practiceView.hidden = view !== "practice";
    els.wrongView.hidden = view !== "wrong";
    els.sheetView.hidden = view !== "practice";
    document.body.dataset.view = view;
    els.navTabs.forEach((tab) => {
      const active = tab.dataset.viewTarget === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (view === "practice") renderPractice();
    if (view === "wrong") renderWrongBook();

    if (options.scroll !== false) scrollToTop(Boolean(options.smooth));
    if (options.focus !== false) {
      const target = view === "practice"
        ? els.questionStem
        : els.wrongTitle;
      target.focus({ preventScroll: true });
    }
  }

  function hideToast() {
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = null;
    toastCallback = null;
    els.toast.hidden = true;
  }

  function showToast(message, actionLabel, callback) {
    if (toastTimer) window.clearTimeout(toastTimer);
    els.toast.hidden = false;
    els.toastMessage.textContent = message;
    toastCallback = typeof callback === "function" ? callback : null;
    els.toastAction.hidden = !actionLabel;
    if (actionLabel) els.toastAction.textContent = actionLabel;
    toastTimer = window.setTimeout(hideToast, actionLabel ? 6500 : 2800);
  }

  function removeWrongItem(id) {
    const index = state.wrongBook.findIndex((item) => item.id === id);
    if (index < 0) return;
    const [removed] = state.wrongBook.splice(index, 1);
    normalizePracticeContext();
    persist();
    renderWrongBook();
    showToast("已从错题集移出本题", "撤销", () => {
      if (state.wrongBook.some((item) => item.id === removed.id)) return;
      state.wrongBook.splice(Math.min(index, state.wrongBook.length), 0, removed);
      persist();
      renderWrongBook();
      showToast("已恢复本题");
    });
  }

  function retryQuestion(id) {
    if (!questionMap.has(id)) return;
    state.practiceMode = "wrong";
    state.currentId = id;
    delete state.responses[id];
    persist();
    switchView("practice");
  }

  function startWrongPractice() {
    const wrongIds = state.wrongBook.map((item) => item.id).filter((id) => questionMap.has(id));
    if (wrongIds.length === 0) return;

    if (state.practiceMode !== "wrong") {
      // Each new wrong-only session starts with fresh attempts.
      wrongIds.forEach((id) => delete state.responses[id]);
      state.practiceMode = "wrong";
      state.currentId = wrongIds[0];
    } else if (!wrongIds.includes(state.currentId)) {
      state.currentId = wrongIds[0];
    }
    persist();
    switchView("practice");
  }

  function exitWrongPractice() {
    if (state.practiceMode !== "wrong") return;
    cancelAutoAdvance();
    state.practiceMode = "all";
    persist();
    renderPractice();
    showToast("已退出错题专项练习");
  }

  function clearAllPracticeData() {
    cancelAutoAdvance();
    const snapshot = JSON.parse(JSON.stringify(state));
    state = defaultState();
    persist();
    renderPractice();
    renderWrongBook();
    renderSheet();
    switchView("practice", { focus: false, scroll: false });
    showToast("全部做题数据已一键清空", "撤销", () => {
      state = sanitizeState(snapshot);
      persist();
      renderPractice();
      renderWrongBook();
      renderSheet();
      switchView(state.currentView, { focus: false, scroll: false });
      showToast("已恢复清空前的做题数据");
    });
  }

  function openConfirm(title, message, confirmLabel, callback) {
    hideToast();
    pendingConfirm = callback;
    focusBeforeModal = document.activeElement;
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOkBtn.textContent = confirmLabel;
    els.confirmOverlay.hidden = false;
    document.body.classList.add("modal-open");
    window.setTimeout(() => els.confirmCancelBtn.focus(), 0);
  }

  function closeConfirm(restoreFocus = true) {
    pendingConfirm = null;
    els.confirmOverlay.hidden = true;
    document.body.classList.remove("modal-open");
    if (restoreFocus && focusBeforeModal && typeof focusBeforeModal.focus === "function") {
      focusBeforeModal.focus({ preventScroll: true });
    }
    focusBeforeModal = null;
  }

  function confirmPending() {
    const callback = pendingConfirm;
    closeConfirm(false);
    if (typeof callback === "function") callback();
  }

  els.navTabs.forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.viewTarget));
  });
  els.goPracticeFromEmpty.addEventListener("click", () => switchView("practice"));
  els.submitBtn.addEventListener("click", handleSubmitButton);
  els.prevBtn.addEventListener("click", () => goRelative(-1));
  els.nextBtn.addEventListener("click", () => goRelative(1));
  els.jumpToSheetBtn.addEventListener("click", () => {
    const behavior = reduceMotion.matches ? "auto" : "smooth";
    els.sheetTitle.focus({ preventScroll: true });
    if (window.matchMedia("(min-width: 900px)").matches) {
      els.sheetView.scrollTo({ top: 0, behavior });
    } else {
      els.sheetView.scrollIntoView({ behavior, block: "start" });
    }
  });

  els.clearWrongBtn.addEventListener("click", () => {
    const count = state.wrongBook.length;
    if (count === 0) return;
    openConfirm(
      "清空错题集？",
      `将移除错题集中的 ${count} 道题。已经提交的答题结果仍会保留在答题卡中。`,
      "清空错题",
      () => {
        state.wrongBook = [];
        state.practiceMode = "all";
        persist();
        renderWrongBook();
        showToast("错题集已清空");
      },
    );
  });

  els.wrongList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const id = button.dataset.id;
    if (button.dataset.action === "remove") removeWrongItem(id);
    if (button.dataset.action === "retry") retryQuestion(id);
  });

  els.clearAllHeaderBtn.addEventListener("click", clearAllPracticeData);
  els.resetAllBtn.addEventListener("click", clearAllPracticeData);
  els.exitWrongModeBtn.addEventListener("click", exitWrongPractice);
  els.startWrongPracticeBtn.addEventListener("click", startWrongPractice);

  els.toastAction.addEventListener("click", () => {
    const callback = toastCallback;
    hideToast();
    if (callback) callback();
  });

  els.confirmCancelBtn.addEventListener("click", () => closeConfirm());
  els.confirmOkBtn.addEventListener("click", confirmPending);
  els.confirmOverlay.addEventListener("click", (event) => {
    if (event.target === els.confirmOverlay) closeConfirm();
  });

  document.addEventListener("keydown", (event) => {
    if (!els.confirmOverlay.hidden) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeConfirm();
        return;
      }
      if (event.key === "Tab") {
        const focusable = [els.confirmCancelBtn, els.confirmOkBtn];
        const index = focusable.indexOf(document.activeElement);
        if (event.shiftKey && index <= 0) {
          event.preventDefault();
          focusable[focusable.length - 1].focus();
        } else if (!event.shiftKey && index === focusable.length - 1) {
          event.preventDefault();
          focusable[0].focus();
        }
      }
      return;
    }

    if (state.currentView !== "practice" || event.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goRelative(-1);
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goRelative(1);
      return;
    }
    if (/^[1-5]$/.test(event.key)) {
      const question = currentQuestion();
      const option = question.options[Number(event.key) - 1];
      if (option) {
        event.preventDefault();
        chooseOption(option.letter);
      }
      return;
    }
    if (event.key === "Enter" && event.target.closest && event.target.closest("#optionsHost")) {
      const response = state.responses[currentQuestion().id];
      if (response && response.selected.length > 0 && !response.submitted) {
        event.preventDefault();
        submitCurrent();
      }
    }
  });

  // Initialize from the saved view and keep all UI derived from the same state.
  els.overallTotal.textContent = String(questions.length);
  updateHeaderStats();
  switchView(state.currentView, { focus: false, scroll: false });

  // A page restored from the back-forward cache should mirror the latest storage.
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    cancelAutoAdvance();
    state = loadState();
    updateHeaderStats();
    switchView(state.currentView, { focus: false, scroll: false });
  });
})();
