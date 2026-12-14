(() => {
  const STORAGE_KEY = "wedding_checklist_data_v1";
  const PASSCODE_STORAGE_KEY = "wedding_checklist_unlocked_v1";
  const CLIENT_ID = `client-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // Firebase Runtime Handles
  let dbRef = null;
  let firebaseEnabled = false;
  let hasReceivedRemote = false;

  // App State
  let state = loadState();
  let activeTab = "checklist"; // "checklist" | "notes"
  let activeFilter = "all"; // "all" | "todo" | "done" | "memo"
  let selectedCategoryId = "all";
  let searchQuery = "";
  let noteSearchQuery = "";
  let collapsedCategories = new Set();
  let lastDeletedTodo = null;
  let toastTimer = null;

  // DOM Elements
  const headerVenue = document.getElementById("headerVenue");
  const syncStatusBtn = document.getElementById("syncStatusBtn");
  const syncStatusText = document.getElementById("syncStatusText");
  const syncHelpText = document.getElementById("syncHelpText");
  const ddayBtn = document.getElementById("ddayBtn");
  const ddayText = document.getElementById("ddayText");
  const settingsBtn = document.getElementById("settingsBtn");

  // Lock Overlay Elements
  const lockOverlay = document.getElementById("lockOverlay");
  const lockForm = document.getElementById("lockForm");
  const lockPasscodeInput = document.getElementById("lockPasscodeInput");
  const lockError = document.getElementById("lockError");

  const progressCount = document.getElementById("progressCount");
  const progressPercent = document.getElementById("progressPercent");
  const progressFill = document.getElementById("progressFill");
  const notesCountBadge = document.getElementById("notesCountBadge");

  const tabBtns = document.querySelectorAll(".tab-btn");
  const checklistView = document.getElementById("checklistView");
  const notesView = document.getElementById("notesView");

  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const filterPills = document.querySelectorAll(".pill[data-filter]");
  const toggleAllCollapseBtn = document.getElementById("toggleAllCollapseBtn");
  const categoryChips = document.getElementById("categoryChips");
  const categoriesContainer = document.getElementById("categoriesContainer");

  const noteSearchInput = document.getElementById("noteSearchInput");
  const inlineAddNoteBtn = document.getElementById("inlineAddNoteBtn");
  const extraNotesList = document.getElementById("extraNotesList");
  const todoMemosList = document.getElementById("todoMemosList");
  const todoMemoCount = document.getElementById("todoMemoCount");

  const fabBtn = document.getElementById("fabBtn");
  const modalBackdrop = document.getElementById("modalBackdrop");

  // Todo Modal Elements
  const todoModal = document.getElementById("todoModal");
  const todoModalTitle = document.getElementById("todoModalTitle");
  const todoForm = document.getElementById("todoForm");
  const todoEditId = document.getElementById("todoEditId");
  const todoOriginalCatId = document.getElementById("todoOriginalCatId");
  const todoCategorySelect = document.getElementById("todoCategorySelect");
  const todoTextInput = document.getElementById("todoTextInput");
  const todoNoteInput = document.getElementById("todoNoteInput");
  const todoDoneRow = document.getElementById("todoDoneRow");
  const todoDoneCheckbox = document.getElementById("todoDoneCheckbox");
  const deleteTodoBtn = document.getElementById("deleteTodoBtn");

  // Note Modal Elements
  const noteModal = document.getElementById("noteModal");
  const noteModalTitle = document.getElementById("noteModalTitle");
  const noteForm = document.getElementById("noteForm");
  const noteEditId = document.getElementById("noteEditId");
  const noteTitleInput = document.getElementById("noteTitleInput");
  const noteTagInput = document.getElementById("noteTagInput");
  const noteContentInput = document.getElementById("noteContentInput");
  const deleteNoteBtn = document.getElementById("deleteNoteBtn");

  // Settings Modal Elements
  const settingsModal = document.getElementById("settingsModal");
  const weddingInfoForm = document.getElementById("weddingInfoForm");
  const venueInput = document.getElementById("venueInput");
  const weddingDateInput = document.getElementById("weddingDateInput");
  const newCategoryInput = document.getElementById("newCategoryInput");
  const addCategoryBtn = document.getElementById("addCategoryBtn");
  const copyBackupBtn = document.getElementById("copyBackupBtn");
  const downloadBackupBtn = document.getElementById("downloadBackupBtn");
  const pasteRestoreBtn = document.getElementById("pasteRestoreBtn");
  const uploadBackupInput = document.getElementById("uploadBackupInput");
  const resetDataBtn = document.getElementById("resetDataBtn");

  // Toast Elements
  const toastEl = document.getElementById("toast");
  const toastMessage = document.getElementById("toastMessage");
  const toastActionBtn = document.getElementById("toastActionBtn");

  function cloneInitialData() {
    return JSON.parse(JSON.stringify(window.INITIAL_WEDDING_DATA));
  }

  function toArray(val) {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (val && typeof val === "object") return Object.values(val).filter(Boolean);
    return [];
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object") return cloneInitialData();
    const rawCats = toArray(raw.categories);
    if (rawCats.length === 0) return cloneInitialData();

    return {
      weddingDate: typeof raw.weddingDate === "string" ? raw.weddingDate : "",
      venueName: typeof raw.venueName === "string" ? raw.venueName : "더링크 서울",
      categories: rawCats.map((cat, idx) => ({
        id: cat.id || `cat-${idx + 1}`,
        number: Number(cat.number) || idx + 1,
        title: String(cat.title || `카테고리 ${idx + 1}`),
        shortTitle: String(cat.shortTitle || cat.title || `카테고리 ${idx + 1}`),
        items: toArray(cat.items).map((item, itemIdx) => ({
          id: item.id || `item-${idx + 1}-${itemIdx + 1}`,
          text: String(item.text || ""),
          done: Boolean(item.done),
          note: typeof item.note === "string" ? item.note : ""
        }))
      })),
      extraNotes: toArray(raw.extraNotes).map((note, noteIdx) => ({
        id: note.id || `note-${noteIdx + 1}`,
        title: String(note.title || "제목 없음"),
        tag: typeof note.tag === "string" ? note.tag : "",
        content: String(note.content || ""),
        updatedAt: note.updatedAt || new Date().toISOString()
      }))
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneInitialData();
      return normalizeState(JSON.parse(raw));
    } catch {
      return cloneInitialData();
    }
  }

  function saveLocalOnly() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("저장 공간이 부족해 저장하지 못했습니다.");
    }
  }

  function setSyncBadge(status, label, helpMsg) {
    if (!syncStatusBtn || !syncStatusText) return;
    syncStatusBtn.classList.remove("connected", "syncing", "error");
    if (status) syncStatusBtn.classList.add(status);
    syncStatusText.textContent = label;
    if (syncHelpText && helpMsg) {
      syncHelpText.textContent = helpMsg;
    }
  }

  function saveStateFullOverwrite() {
    saveLocalOnly();

    if (firebaseEnabled && dbRef) {
      setSyncBadge("syncing", "저장 중...");
      const payload = {
        ...state,
        _updatedAt: Date.now(),
        _clientId: CLIENT_ID
      };
      dbRef
        .set(payload)
        .then(() => {
          setSyncBadge(
            "connected",
            "실시간 동기화",
            "Firebase 실시간 동기화가 연결되어 있습니다. 수정 사항이 상대방 기기에도 바로 반영됩니다."
          );
        })
        .catch(() => {
          setSyncBadge(
            "error",
            "동기화 오류",
            "Firebase 쓰기 권한이 거부되었습니다. Realtime Database 규칙(Rules)을 확인해 주세요."
          );
          showToast("서버 동기화에 실패했습니다. (로컬에는 저장됨)");
        });
    }
  }

  // Conflict-free atomic state mutation: applies locally immediately,
  // and merges cleanly on top of the latest Firebase server state via transaction
  // so two people editing different memos/todos simultaneously never overwrite each other.
  function mutateState(updater) {
    updater(state);
    saveLocalOnly();
    renderAll();

    if (firebaseEnabled && dbRef) {
      setSyncBadge("syncing", "동기화 중...");
      try {
        window.firebase.database().goOnline();
      } catch {
        // ignore
      }
      dbRef
        .transaction((remoteVal) => {
          const base = remoteVal ? normalizeState(remoteVal) : normalizeState(state);
          updater(base);
          return {
            ...base,
            _updatedAt: Date.now(),
            _clientId: CLIENT_ID
          };
        })
        .then((result) => {
          if (result && result.committed && result.snapshot && result.snapshot.val()) {
            state = normalizeState(result.snapshot.val());
            saveLocalOnly();
            renderAll();
          }
          setSyncBadge(
            "connected",
            "실시간 동기화",
            "Firebase 실시간 동기화가 연결되어 있습니다. 수정 사항이 상대방 기기에도 바로 반영됩니다."
          );
        })
        .catch(() => {
          setSyncBadge(
            "error",
            "동기화 오류",
            "Firebase 쓰기 권한이 거부되었거나 네트워크 오류입니다. 잠시 후 다시 시도해 주세요."
          );
          showToast("서버 동기화에 실패했습니다. (로컬에는 저장됨)");
        });
    }
  }

  function forceSyncFromServer(showFeedback = false) {
    if (!firebaseEnabled || !dbRef) {
      if (showFeedback) openSettingsModal();
      return;
    }

    setSyncBadge("syncing", "새로고침...");
    try {
      window.firebase.database().goOnline();
    } catch {
      // ignore
    }

    dbRef
      .once("value")
      .then((snapshot) => {
        const remoteVal = snapshot.val();
        if (remoteVal) {
          hasReceivedRemote = true;
          state = normalizeState(remoteVal);
          saveLocalOnly();
          if (!dragState) renderAll();
        }
        setSyncBadge(
          "connected",
          "실시간 동기화",
          "Firebase 실시간 동기화가 연결되어 있습니다. 체크와 메모가 상대방 기기에도 바로 반영됩니다."
        );
        if (showFeedback) {
          showToast("최신 데이터로 동기화했습니다.");
        }
      })
      .catch(() => {
        setSyncBadge(
          "error",
          "연결 오류",
          "서버에서 최신 데이터를 가져오지 못했습니다. 네트워크를 확인해 주세요."
        );
        if (showFeedback) {
          showToast("동기화에 실패했습니다. 네트워크를 확인해 주세요.");
        }
      });
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function formatDate(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${y}.${m}.${day} ${hh}:${mm}`;
  }

  // Rendering Header & Stats
  function renderHeader() {
    headerVenue.textContent = state.venueName || "";
    headerVenue.classList.toggle("hidden", !state.venueName);

    if (state.weddingDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const target = new Date(state.weddingDate + "T00:00:00");
      const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) {
        ddayText.textContent = `D-${diffDays}`;
      } else if (diffDays === 0) {
        ddayText.textContent = "D-Day 💍";
      } else {
        ddayText.textContent = `D+${Math.abs(diffDays)}`;
      }
    } else {
      ddayText.textContent = "D-Day 설정";
    }

    let total = 0;
    let done = 0;
    let todoMemos = 0;

    state.categories.forEach((cat) => {
      cat.items.forEach((item) => {
        total += 1;
        if (item.done) done += 1;
        if (item.note && item.note.trim()) todoMemos += 1;
      });
    });

    const pct = total === 0 ? 0 : Math.round((done / total) * 100);
    progressCount.textContent = `${done} / ${total} 완료`;
    progressPercent.textContent = `${pct}%`;
    progressFill.style.width = `${pct}%`;

    const totalNotesCount = state.extraNotes.length + todoMemos;
    notesCountBadge.textContent = totalNotesCount;
    notesCountBadge.classList.toggle("hidden", totalNotesCount === 0);
  }

  function renderCategoryChips() {
    const chips = [
      `<button type="button" class="cat-chip ${selectedCategoryId === "all" ? "active" : ""}" data-cat-id="all">전체 (${state.categories.length})</button>`
    ];

    state.categories.forEach((cat) => {
      const label = cat.shortTitle || cat.title;
      chips.push(
        `<button type="button" class="cat-chip ${selectedCategoryId === cat.id ? "active" : ""}" data-cat-id="${cat.id}">${cat.number}. ${escapeHtml(label)}</button>`
      );
    });

    categoryChips.innerHTML = chips.join("");
  }

  function matchesFilter(item) {
    if (activeFilter === "todo" && item.done) return false;
    if (activeFilter === "done" && !item.done) return false;
    if (activeFilter === "memo" && !(item.note && item.note.trim())) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const inText = item.text.toLowerCase().includes(q);
      const inNote = (item.note || "").toLowerCase().includes(q);
      if (!inText && !inNote) return false;
    }

    return true;
  }

  function renderChecklist() {
    const visibleCategories = state.categories.filter((cat) => {
      if (selectedCategoryId !== "all" && cat.id !== selectedCategoryId) return false;
      return true;
    });

    const cardsHtml = [];

    visibleCategories.forEach((cat) => {
      const filteredItems = cat.items.filter(matchesFilter);

      // When filtering or searching across all categories, hide empty categories
      const isFiltering = activeFilter !== "all" || searchQuery.length > 0;
      if (isFiltering && filteredItems.length === 0) return;

      const totalCount = cat.items.length;
      const doneCount = cat.items.filter((i) => i.done).length;
      const pct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);
      const allDone = totalCount > 0 && doneCount === totalCount;
      const isCollapsed = collapsedCategories.has(cat.id) && !searchQuery;

      const itemsHtml = filteredItems.length
        ? filteredItems
            .map((item) => {
              const hasNote = Boolean(item.note && item.note.trim());
              return `
                <li class="todo-item ${item.done ? "done" : ""}" data-cat-id="${cat.id}" data-item-id="${item.id}">
                  <button type="button" class="drag-handle" data-action="drag" aria-label="순서 변경" title="드래그하여 순서 변경">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                      <line x1="3" y1="5.5" x2="13" y2="5.5"></line>
                      <line x1="3" y1="10.5" x2="13" y2="10.5"></line>
                    </svg>
                  </button>
                  <button type="button" class="todo-check-btn" data-action="toggle" aria-label="${item.done ? "완료 해제" : "완료 표시"}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </button>
                  <div class="todo-content" data-action="edit">
                    <span class="todo-text">${escapeHtml(item.text)}</span>
                    ${hasNote ? `<div class="todo-note-preview">${escapeHtml(item.note.trim())}</div>` : ""}
                  </div>
                  <div class="todo-actions">
                    <button type="button" class="todo-action-btn ${hasNote ? "has-note" : ""}" data-action="edit" aria-label="디테일 메모 작성 및 수정" title="메모 · 수정">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9"></path>
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                      </svg>
                    </button>
                    <button type="button" class="todo-action-btn" data-action="delete" aria-label="삭제" title="삭제">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                        <path d="M10 11v6"></path>
                        <path d="M14 11v6"></path>
                      </svg>
                    </button>
                  </div>
                </li>
              `;
            })
            .join("")
        : `<li class="todo-item" style="justify-content:center;color:var(--text-subtle);font-size:13px;">등록된 할 일이 없습니다. + 버튼으로 추가해 보세요.</li>`;

      cardsHtml.push(`
        <section class="category-card ${isCollapsed ? "collapsed" : ""}" data-cat-id="${cat.id}">
          <div class="category-header" data-action="toggle-collapse">
            <div class="category-header-left">
              <span class="cat-num ${allDone ? "all-done" : ""}">${cat.number}</span>
              <div class="cat-title-wrap">
                <h2 class="cat-title">${escapeHtml(cat.title)}</h2>
                <div class="cat-meta">
                  <span class="cat-stat">${doneCount} / ${totalCount}</span>
                  <div class="cat-mini-bar">
                    <div class="cat-mini-fill ${allDone ? "all-done" : ""}" style="width: ${pct}%"></div>
                  </div>
                </div>
              </div>
            </div>
            <div class="category-header-right">
              <button type="button" class="cat-add-btn" data-action="quick-add" data-cat-id="${cat.id}" aria-label="${escapeHtml(cat.title)}에 할 일 추가">+</button>
              <span class="chevron" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </span>
            </div>
          </div>
          <ul class="todo-list">${itemsHtml}</ul>
        </section>
      `);
    });

    if (cardsHtml.length === 0) {
      categoriesContainer.innerHTML = `
        <div class="empty-state">
          <p>조건에 맞는 할 일이 없습니다.</p>
          <button type="button" class="secondary-btn" id="clearFiltersBtn">필터 초기화</button>
        </div>
      `;
    } else {
      categoriesContainer.innerHTML = cardsHtml.join("");
    }

    updateCollapseAllButtonText();
  }

  function updateCollapseAllButtonText() {
    const allCollapsed =
      state.categories.length > 0 &&
      state.categories.every((cat) => collapsedCategories.has(cat.id));
    toggleAllCollapseBtn.textContent = allCollapsed ? "모두 펼치기" : "모두 접기";
  }

  // Rendering Notes View
  function renderNotesView() {
    const q = noteSearchQuery.trim().toLowerCase();

    const filteredExtra = state.extraNotes.filter((n) => {
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        (n.tag || "").toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
      );
    });

    if (filteredExtra.length === 0) {
      extraNotesList.innerHTML = `
        <div class="empty-state">
          <p>${q ? "검색된 메모가 없습니다." : "아직 작성된 기타 메모가 없습니다."}</p>
          ${!q ? `<button type="button" class="primary-soft-btn" data-action="open-new-note">+ 첫 메모 작성하기</button>` : ""}
        </div>
      `;
    } else {
      extraNotesList.innerHTML = filteredExtra
        .map(
          (note) => `
          <article class="note-card" data-note-id="${note.id}">
            <div class="note-card-top">
              <h3 class="note-card-title">${escapeHtml(note.title)}</h3>
              ${note.tag ? `<span class="note-tag">${escapeHtml(note.tag)}</span>` : ""}
            </div>
            <p class="note-card-body">${escapeHtml(note.content)}</p>
            <div class="note-card-date">${formatDate(note.updatedAt)}</div>
          </article>
        `
        )
        .join("");
    }

    // Collect memos attached to checklist items
    const itemMemos = [];
    state.categories.forEach((cat) => {
      cat.items.forEach((item) => {
        if (item.note && item.note.trim()) {
          if (
            !q ||
            item.text.toLowerCase().includes(q) ||
            item.note.toLowerCase().includes(q) ||
            cat.title.toLowerCase().includes(q)
          ) {
            itemMemos.push({ cat, item });
          }
        }
      });
    });

    todoMemoCount.textContent = `${itemMemos.length}개`;

    if (itemMemos.length === 0) {
      todoMemosList.innerHTML = `
        <div class="empty-state">
          <p>${q ? "검색된 할 일 메모가 없습니다." : "체크리스트 항목을 눌러 디테일 메모를 남기면 여기에 자동으로 모아집니다."}</p>
        </div>
      `;
    } else {
      todoMemosList.innerHTML = itemMemos
        .map(
          ({ cat, item }) => `
          <article class="note-card" data-todo-memo-cat="${cat.id}" data-todo-memo-id="${item.id}">
            <div class="note-card-top">
              <h3 class="note-card-title">${item.done ? "✓ " : ""}${escapeHtml(item.text)}</h3>
              <span class="note-tag">${cat.number}. ${escapeHtml(cat.shortTitle || cat.title)}</span>
            </div>
            <p class="note-card-body">${escapeHtml(item.note.trim())}</p>
          </article>
        `
        )
        .join("");
    }
  }

  function renderAll() {
    renderHeader();
    renderCategoryChips();
    renderChecklist();
    renderNotesView();
  }

  // Modal Helpers
  function openModal(modalEl) {
    closeAllModals();
    modalBackdrop.classList.remove("hidden");
    modalEl.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeAllModals() {
    modalBackdrop.classList.add("hidden");
    todoModal.classList.add("hidden");
    noteModal.classList.add("hidden");
    settingsModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  function populateCategorySelect(selectedId) {
    todoCategorySelect.innerHTML = state.categories
      .map(
        (cat) =>
          `<option value="${cat.id}" ${cat.id === selectedId ? "selected" : ""}>${cat.number}. ${escapeHtml(cat.title)}</option>`
      )
      .join("");
  }

  function openAddTodoModal(preselectedCatId) {
    const defaultCat =
      preselectedCatId ||
      (selectedCategoryId !== "all" ? selectedCategoryId : state.categories[0]?.id);
    todoModalTitle.textContent = "새 할 일 추가";
    todoEditId.value = "";
    todoOriginalCatId.value = "";
    populateCategorySelect(defaultCat);
    todoTextInput.value = "";
    todoNoteInput.value = "";
    todoDoneCheckbox.checked = false;
    todoDoneRow.classList.add("hidden");
    deleteTodoBtn.classList.add("hidden");
    openModal(todoModal);
    setTimeout(() => todoTextInput.focus(), 60);
  }

  function openEditTodoModal(catId, itemId) {
    const cat = state.categories.find((c) => c.id === catId);
    const item = cat?.items.find((i) => i.id === itemId);
    if (!cat || !item) return;

    todoModalTitle.textContent = "할 일 · 디테일 메모";
    todoEditId.value = item.id;
    todoOriginalCatId.value = cat.id;
    populateCategorySelect(cat.id);
    todoTextInput.value = item.text;
    todoNoteInput.value = item.note || "";
    todoDoneCheckbox.checked = Boolean(item.done);
    todoDoneRow.classList.remove("hidden");
    deleteTodoBtn.classList.remove("hidden");
    openModal(todoModal);
  }

  function openAddNoteModal() {
    noteModalTitle.textContent = "새 기타 메모 작성";
    noteEditId.value = "";
    noteTitleInput.value = "";
    noteTagInput.value = "";
    noteContentInput.value = "";
    deleteNoteBtn.classList.add("hidden");
    openModal(noteModal);
    setTimeout(() => noteTitleInput.focus(), 60);
  }

  function openEditNoteModal(noteId) {
    const note = state.extraNotes.find((n) => n.id === noteId);
    if (!note) return;

    noteModalTitle.textContent = "기타 메모 수정";
    noteEditId.value = note.id;
    noteTitleInput.value = note.title;
    noteTagInput.value = note.tag || "";
    noteContentInput.value = note.content;
    deleteNoteBtn.classList.remove("hidden");
    openModal(noteModal);
  }

  function openSettingsModal() {
    venueInput.value = state.venueName || "";
    weddingDateInput.value = state.weddingDate || "";
    newCategoryInput.value = "";
    openModal(settingsModal);
  }

  // Toast
  function showToast(message, actionLabel, actionCallback) {
    clearTimeout(toastTimer);
    toastMessage.textContent = message;
    if (actionLabel && actionCallback) {
      toastActionBtn.textContent = actionLabel;
      toastActionBtn.classList.remove("hidden");
      toastActionBtn.onclick = () => {
        actionCallback();
        hideToast();
      };
    } else {
      toastActionBtn.classList.add("hidden");
      toastActionBtn.onclick = null;
    }
    toastEl.classList.remove("hidden");
    toastTimer = setTimeout(hideToast, actionLabel ? 4500 : 2400);
  }

  function hideToast() {
    toastEl.classList.add("hidden");
  }

  // CRUD Operations
  function toggleTodoDone(catId, itemId) {
    const cat = state.categories.find((c) => c.id === catId);
    const item = cat?.items.find((i) => i.id === itemId);
    if (!item) return;
    const nextDone = !item.done;

    mutateState((s) => {
      const targetCat = s.categories.find((c) => c.id === catId);
      const targetItem = targetCat?.items.find((i) => i.id === itemId);
      if (targetItem) targetItem.done = nextDone;
    });
  }

  function deleteTodo(catId, itemId) {
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) return;
    const idx = cat.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return;

    const removedCopy = { ...cat.items[idx] };
    lastDeletedTodo = { catId, index: idx, item: removedCopy };

    mutateState((s) => {
      const targetCat = s.categories.find((c) => c.id === catId);
      if (!targetCat) return;
      const targetIdx = targetCat.items.findIndex((i) => i.id === itemId);
      if (targetIdx !== -1) targetCat.items.splice(targetIdx, 1);
    });

    showToast(`"${removedCopy.text}" 삭제됨`, "되돌리기", () => {
      if (!lastDeletedTodo) return;
      const restore = lastDeletedTodo;
      lastDeletedTodo = null;
      mutateState((s) => {
        const targetCat = s.categories.find((c) => c.id === restore.catId);
        if (targetCat && !targetCat.items.some((i) => i.id === restore.item.id)) {
          const insertAt = Math.min(restore.index, targetCat.items.length);
          targetCat.items.splice(insertAt, 0, { ...restore.item });
        }
      });
    });
  }

  function reorderCategoryItems(catId, newVisibleOrder) {
    const visibleSet = new Set(newVisibleOrder);
    mutateState((s) => {
      const targetCat = s.categories.find((c) => c.id === catId);
      if (!targetCat) return;

      const byId = new Map(targetCat.items.map((item) => [item.id, item]));
      const orderedVisible = newVisibleOrder
        .map((id) => byId.get(id))
        .filter(Boolean);

      const slots = [];
      targetCat.items.forEach((item, idx) => {
        if (visibleSet.has(item.id)) slots.push(idx);
      });

      if (slots.length !== orderedVisible.length) return;
      slots.forEach((slotIdx, i) => {
        targetCat.items[slotIdx] = orderedVisible[i];
      });
    });
  }

  // Pointer-based Drag-to-Reorder (works on iOS Safari, Android Chrome, and Desktop)
  let dragState = null;

  categoriesContainer.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".drag-handle");
    if (!handle) return;

    const itemEl = handle.closest(".todo-item[data-item-id]");
    const listEl = handle.closest(".todo-list");
    if (!itemEl || !listEl) return;

    e.preventDefault();

    const catId = itemEl.dataset.catId;
    const initialOrder = Array.from(listEl.querySelectorAll(".todo-item[data-item-id]")).map(
      (el) => el.dataset.itemId
    );

    if (initialOrder.length < 2) return;

    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    itemEl.classList.add("dragging");
    listEl.classList.add("is-reordering");

    dragState = {
      pointerId: e.pointerId,
      handle,
      itemEl,
      listEl,
      catId,
      initialOrder
    };
  });

  window.addEventListener(
    "pointermove",
    (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      e.preventDefault();

      const { itemEl, listEl } = dragState;
      const siblings = Array.from(
        listEl.querySelectorAll(".todo-item[data-item-id]:not(.dragging)")
      );

      let insertTarget = null;
      for (const sibling of siblings) {
        const rect = sibling.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) {
          insertTarget = sibling;
          break;
        }
      }

      if (insertTarget) {
        if (itemEl.nextElementSibling !== insertTarget) {
          listEl.insertBefore(itemEl, insertTarget);
        }
      } else if (listEl.lastElementChild !== itemEl) {
        listEl.appendChild(itemEl);
      }

      // Gentle auto-scroll near viewport top/bottom on mobile
      if (e.clientY < 84) {
        window.scrollBy(0, -10);
      } else if (e.clientY > window.innerHeight - 84) {
        window.scrollBy(0, 10);
      }
    },
    { passive: false }
  );

  // Extra iOS Safari scroll guard while actively dragging a handle
  window.addEventListener(
    "touchmove",
    (e) => {
      if (dragState) e.preventDefault();
    },
    { passive: false }
  );

  function finishDrag(e) {
    if (!dragState || (e && e.pointerId !== dragState.pointerId)) return;

    const { handle, itemEl, listEl, catId, initialOrder, pointerId } = dragState;
    dragState = null;

    try {
      if (handle.hasPointerCapture(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore
    }

    itemEl.classList.remove("dragging");
    listEl.classList.remove("is-reordering");

    const newOrder = Array.from(listEl.querySelectorAll(".todo-item[data-item-id]")).map(
      (el) => el.dataset.itemId
    );

    const changed =
      newOrder.length === initialOrder.length &&
      newOrder.some((id, idx) => id !== initialOrder[idx]);

    if (changed) {
      reorderCategoryItems(catId, newOrder);
    }
  }

  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);

  // Event Listeners
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      tabBtns.forEach((b) => {
        const isActive = b.dataset.tab === activeTab;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-selected", String(isActive));
      });
      checklistView.classList.toggle("hidden", activeTab !== "checklist");
      notesView.classList.toggle("hidden", activeTab !== "notes");
    });
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value.trim();
    clearSearchBtn.classList.toggle("hidden", !searchQuery);
    renderChecklist();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    renderChecklist();
  });

  noteSearchInput.addEventListener("input", (e) => {
    noteSearchQuery = e.target.value;
    renderNotesView();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFilter = pill.dataset.filter;
      filterPills.forEach((p) => p.classList.toggle("active", p === pill));
      renderChecklist();
    });
  });

  toggleAllCollapseBtn.addEventListener("click", () => {
    const allCollapsed = state.categories.every((cat) => collapsedCategories.has(cat.id));
    if (allCollapsed) {
      collapsedCategories.clear();
    } else {
      state.categories.forEach((cat) => collapsedCategories.add(cat.id));
    }
    renderChecklist();
  });

  categoryChips.addEventListener("click", (e) => {
    const chip = e.target.closest(".cat-chip");
    if (!chip) return;
    selectedCategoryId = chip.dataset.catId;
    if (selectedCategoryId !== "all") {
      collapsedCategories.delete(selectedCategoryId);
    }
    renderCategoryChips();
    renderChecklist();
    chip.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  });

  categoriesContainer.addEventListener("click", (e) => {
    if (e.target.id === "clearFiltersBtn") {
      activeFilter = "all";
      selectedCategoryId = "all";
      searchQuery = "";
      searchInput.value = "";
      clearSearchBtn.classList.add("hidden");
      filterPills.forEach((p) => p.classList.toggle("active", p.dataset.filter === "all"));
      renderCategoryChips();
      renderChecklist();
      return;
    }

    const quickAddBtn = e.target.closest("[data-action='quick-add']");
    if (quickAddBtn) {
      e.stopPropagation();
      openAddTodoModal(quickAddBtn.dataset.catId);
      return;
    }

    const headerEl = e.target.closest("[data-action='toggle-collapse']");
    if (headerEl) {
      const card = headerEl.closest(".category-card");
      const catId = card.dataset.catId;
      if (collapsedCategories.has(catId)) {
        collapsedCategories.delete(catId);
      } else {
        collapsedCategories.add(catId);
      }
      card.classList.toggle("collapsed");
      updateCollapseAllButtonText();
      return;
    }

    const itemEl = e.target.closest(".todo-item");
    if (!itemEl) return;
    const catId = itemEl.dataset.catId;
    const itemId = itemEl.dataset.itemId;
    const actionTarget = e.target.closest("[data-action]");
    if (!actionTarget) return;

    const action = actionTarget.dataset.action;
    if (action === "toggle") {
      toggleTodoDone(catId, itemId);
    } else if (action === "edit") {
      openEditTodoModal(catId, itemId);
    } else if (action === "delete") {
      deleteTodo(catId, itemId);
    }
  });

  extraNotesList.addEventListener("click", (e) => {
    if (e.target.closest("[data-action='open-new-note']")) {
      openAddNoteModal();
      return;
    }
    const card = e.target.closest(".note-card[data-note-id]");
    if (card) {
      openEditNoteModal(card.dataset.noteId);
    }
  });

  todoMemosList.addEventListener("click", (e) => {
    const card = e.target.closest(".note-card[data-todo-memo-id]");
    if (card) {
      openEditTodoModal(card.dataset.todoMemoCat, card.dataset.todoMemoId);
    }
  });

  inlineAddNoteBtn.addEventListener("click", openAddNoteModal);

  fabBtn.addEventListener("click", () => {
    if (activeTab === "notes") {
      openAddNoteModal();
    } else {
      openAddTodoModal();
    }
  });

  ddayBtn.addEventListener("click", openSettingsModal);
  settingsBtn.addEventListener("click", openSettingsModal);

  modalBackdrop.addEventListener("click", closeAllModals);
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", closeAllModals);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });

  // Todo Form Submit
  todoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = todoTextInput.value.trim();
    if (!text) return;

    const targetCatId = todoCategorySelect.value;
    const editId = todoEditId.value;
    const origCatId = todoOriginalCatId.value;
    const note = todoNoteInput.value.trim();
    const nextDone = todoDoneCheckbox.checked;

    if (editId) {
      mutateState((s) => {
        let foundItem = null;
        let sourceCat = s.categories.find((c) => c.id === origCatId);
        let sourceIdx = sourceCat ? sourceCat.items.findIndex((i) => i.id === editId) : -1;

        if (sourceIdx === -1) {
          for (const c of s.categories) {
            const idx = c.items.findIndex((i) => i.id === editId);
            if (idx !== -1) {
              sourceCat = c;
              sourceIdx = idx;
              break;
            }
          }
        }

        const destCat = s.categories.find((c) => c.id === targetCatId);
        if (!sourceCat || sourceIdx === -1 || !destCat) return;

        foundItem = sourceCat.items[sourceIdx];
        foundItem.text = text;
        foundItem.note = note;
        foundItem.done = nextDone;

        if (sourceCat.id !== destCat.id) {
          sourceCat.items.splice(sourceIdx, 1);
          if (!destCat.items.some((i) => i.id === foundItem.id)) {
            destCat.items.push(foundItem);
          }
        }
      });
      showToast("할 일과 메모가 저장되었습니다.");
    } else {
      const newTodoId = generateId("todo");
      collapsedCategories.delete(targetCatId);
      mutateState((s) => {
        const destCat = s.categories.find((c) => c.id === targetCatId);
        if (destCat && !destCat.items.some((i) => i.id === newTodoId)) {
          destCat.items.push({
            id: newTodoId,
            text,
            done: false,
            note
          });
        }
      });
      showToast("새 할 일이 추가되었습니다.");
    }

    closeAllModals();
  });

  deleteTodoBtn.addEventListener("click", () => {
    const editId = todoEditId.value;
    const origCatId = todoOriginalCatId.value;
    if (!editId || !origCatId) return;
    closeAllModals();
    deleteTodo(origCatId, editId);
  });

  // Note Form Submit
  noteForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = noteTitleInput.value.trim();
    const content = noteContentInput.value.trim();
    const tag = noteTagInput.value.trim();
    if (!title || !content) return;

    const editId = noteEditId.value;
    const nowIso = new Date().toISOString();

    if (editId) {
      mutateState((s) => {
        const existing = s.extraNotes.find((n) => n.id === editId);
        if (existing) {
          existing.title = title;
          existing.tag = tag;
          existing.content = content;
          existing.updatedAt = nowIso;
        }
      });
      showToast("메모가 수정되었습니다.");
    } else {
      const newNoteId = generateId("note");
      mutateState((s) => {
        if (!s.extraNotes.some((n) => n.id === newNoteId)) {
          s.extraNotes.unshift({
            id: newNoteId,
            title,
            tag,
            content,
            updatedAt: nowIso
          });
        }
      });
      showToast("새 메모가 저장되었습니다.");
    }

    closeAllModals();
  });

  deleteNoteBtn.addEventListener("click", () => {
    const editId = noteEditId.value;
    if (!editId) return;
    mutateState((s) => {
      const idx = s.extraNotes.findIndex((n) => n.id === editId);
      if (idx !== -1) s.extraNotes.splice(idx, 1);
    });
    closeAllModals();
    showToast("메모가 삭제되었습니다.");
  });

  // Settings Handlers
  weddingInfoForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const nextVenue = venueInput.value.trim();
    const nextDate = weddingDateInput.value;
    mutateState((s) => {
      s.venueName = nextVenue;
      s.weddingDate = nextDate;
    });
    closeAllModals();
    showToast("기본 정보가 저장되었습니다.");
  });

  addCategoryBtn.addEventListener("click", () => {
    const title = newCategoryInput.value.trim();
    if (!title) return;
    const newCatId = generateId("cat");
    newCategoryInput.value = "";
    mutateState((s) => {
      if (s.categories.some((c) => c.id === newCatId)) return;
      const nextNumber =
        s.categories.reduce((max, c) => Math.max(max, Number(c.number) || 0), 0) + 1;
      s.categories.push({
        id: newCatId,
        number: nextNumber,
        title,
        shortTitle: title.slice(0, 8),
        items: []
      });
    });
    showToast(`"${title}" 카테고리가 추가되었습니다.`);
  });

  copyBackupBtn.addEventListener("click", async () => {
    const json = JSON.stringify(state);
    try {
      await navigator.clipboard.writeText(json);
      showToast("백업 코드가 클립보드에 복사되었습니다.");
    } catch {
      window.prompt("아래 백업 코드를 전체 복사해 보관하세요:", json);
    }
  });

  downloadBackupBtn.addEventListener("click", () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `wedding-checklist-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("백업 파일이 다운로드되었습니다.");
  });

  pasteRestoreBtn.addEventListener("click", () => {
    const input = window.prompt("복원할 백업 코드(JSON)를 붙여넣으세요:");
    if (!input) return;
    restoreFromJsonString(input);
  });

  uploadBackupInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      restoreFromJsonString(String(reader.result || ""));
      uploadBackupInput.value = "";
    };
    reader.readAsText(file);
  });

  function restoreFromJsonString(str) {
    try {
      const parsed = JSON.parse(str);
      if (!parsed || !toArray(parsed.categories).length) {
        throw new Error("Invalid format");
      }
      state = normalizeState(parsed);
      selectedCategoryId = "all";
      saveStateFullOverwrite();
      closeAllModals();
      renderAll();
      showToast("백업 데이터를 복원했습니다.");
    } catch {
      showToast("올바른 백업 파일/코드가 아닙니다.");
    }
  }

  resetDataBtn.addEventListener("click", () => {
    const ok = window.confirm(
      "현재 수정한 체크 내역과 메모를 모두 지우고 처음 체크리스트 상태로 되돌릴까요?"
    );
    if (!ok) return;
    state = cloneInitialData();
    selectedCategoryId = "all";
    collapsedCategories.clear();
    saveStateFullOverwrite();
    closeAllModals();
    renderAll();
    showToast("초기 체크리스트로 되돌렸습니다.");
  });

  if (syncStatusBtn) {
    syncStatusBtn.addEventListener("click", () => forceSyncFromServer(true));
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      forceSyncFromServer(false);
    }
  });

  window.addEventListener("online", () => forceSyncFromServer(false));
  window.addEventListener("focus", () => forceSyncFromServer(false));

  function initFirebaseSync() {
    const cfg = window.WEDDING_FIREBASE_CONFIG || {};
    const hasConfig = Boolean(cfg.apiKey && cfg.databaseURL && window.firebase);

    if (!hasConfig) {
      setSyncBadge(
        "",
        "로컬 모드",
        "firebase-config.js에 Firebase 설정을 입력하면 두 사람의 기기가 실시간으로 자동 동기화됩니다."
      );
      return;
    }

    try {
      const firebaseConfig = {
        apiKey: cfg.apiKey,
        authDomain: cfg.authDomain,
        databaseURL: cfg.databaseURL,
        projectId: cfg.projectId,
        storageBucket: cfg.storageBucket,
        messagingSenderId: cfg.messagingSenderId,
        appId: cfg.appId
      };

      if (!window.firebase.apps.length) {
        window.firebase.initializeApp(firebaseConfig);
      }

      const db = window.firebase.database();
      const roomId = String(cfg.roomId || "our-wedding-checklist").replace(/[.#$/[\]]/g, "_");
      dbRef = db.ref(`wedding_checklists/${roomId}`);
      firebaseEnabled = true;

      setSyncBadge("syncing", "연결 중...");

      db.ref(".info/connected").on("value", (snap) => {
        if (snap.val() === true) {
          setSyncBadge(
            "connected",
            "실시간 동기화",
            "Firebase 실시간 동기화가 연결되어 있습니다. 체크와 메모가 상대방 기기에도 바로 반영됩니다."
          );
        } else {
          setSyncBadge(
            "syncing",
            "오프라인",
            "인터넷 연결이 끊겨 있습니다. 다시 연결되면 자동으로 동기화됩니다."
          );
        }
      });

      dbRef.on(
        "value",
        (snapshot) => {
          const remoteVal = snapshot.val();
          if (!remoteVal) {
            // First-time seed into empty Firebase DB
            saveStateFullOverwrite();
            hasReceivedRemote = true;
            return;
          }

          hasReceivedRemote = true;
          state = normalizeState(remoteVal);
          saveLocalOnly();
          if (!dragState) renderAll();
        },
        () => {
          setSyncBadge(
            "error",
            "연결 오류",
            "Firebase 연결 또는 읽기 권한 오류가 발생했습니다. firebase-config.js와 Database Rules를 확인해 주세요."
          );
        }
      );
    } catch {
      firebaseEnabled = false;
      setSyncBadge(
        "error",
        "설정 오류",
        "firebase-config.js 설정값을 다시 확인해 주세요."
      );
    }
  }

  function initPasscodeGate(onUnlocked) {
    const cfg = window.WEDDING_FIREBASE_CONFIG || {};
    const passcode = String(cfg.passcode || "").trim();

    if (!passcode) {
      onUnlocked();
      return;
    }

    if (localStorage.getItem(PASSCODE_STORAGE_KEY) === passcode) {
      onUnlocked();
      return;
    }

    lockOverlay.classList.remove("hidden");
    setTimeout(() => lockPasscodeInput.focus(), 60);

    lockForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (lockPasscodeInput.value.trim() === passcode) {
        localStorage.setItem(PASSCODE_STORAGE_KEY, passcode);
        lockOverlay.classList.add("hidden");
        lockError.classList.add("hidden");
        onUnlocked();
      } else {
        lockError.classList.remove("hidden");
        lockPasscodeInput.select();
      }
    });
  }

  // Boot App
  renderAll();
  initPasscodeGate(() => {
    initFirebaseSync();
  });
})();
