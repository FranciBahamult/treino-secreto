/**
 * Treino Secreto - Melhores do Ano 2026
 * Supabase: Auth (Google) + tabelas + Storage.
 * Suporta votação geral e votação por academia.
 */
(function () {
  'use strict';

  const POLL_GERAL = 'melhores-2026';
  const BUCKET = 'candidatos-fotos';
  const VOTING_DEADLINE = new Date(2026, 11, 25, 0, 0, 0); // Encerra após a meia-noite de 24/12/2026 (início de 25/12, horário local)
  const config = window.TREINO_SECRETO_SUPABASE || {};

  function isVotingClosed() {
    return new Date() >= VOTING_DEADLINE;
  }

  function isResultadosScreen(name) {
    return name === 'resultadosMenu' || name === 'resultadosGeral' || name === 'resultadosAcademias' || name === 'resultadosAcademiaDetalhe';
  }

  const state = {
    client: null,
    user: null,
    activeScreen: 'home',
    scope: 'geral', // 'geral' | 'academia'
    academias: [],
    selectedAcademiaId: null,
    candAcademySearch: '',
    votarAcademySearch: '',
    resultadosAcademySearch: '',
    candidatos: [],
    counts: {},        // votos da enquete atual (candidato_id -> total)
    countsGeral: {},   // votos de 'melhores-2026'
    rankingCounts: {}, // votos da academia selecionada nos resultados
    rankingAcademiaId: null,
    myVote: null,      // { voto_id, candidato_id, created_at } | null
    voteConfirmation: null, // { nome, antes, depois, candidatoId, poll }
    loading: false,
    dataSeq: 0,
    rankingSeq: 0
  };

  const dom = {
    userLabel: document.getElementById('user-label'),
    btnAuth: document.getElementById('btn-auth'),
    btnBrandHome: document.getElementById('btn-brand-home'),
    btnOpenMelhores: document.getElementById('btn-open-melhores'),
    btnOpenCandidatosTop: document.getElementById('btn-open-candidatos-top'),
    btnOpenResultadosTop: document.getElementById('btn-open-resultados-top'),

    screens: {
      home: document.getElementById('screen-home'),
      votacaoMenu: document.getElementById('screen-votacao-menu'),
      hub: document.getElementById('screen-hub'),
      candidatosMenu: document.getElementById('screen-candidatos-menu'),
      candidatosAcademias: document.getElementById('screen-candidatos-academias'),
      candidatos: document.getElementById('screen-candidatos'),
      votarAcademias: document.getElementById('screen-votar-academias'),
      votar: document.getElementById('screen-votar'),
      resultadosMenu: document.getElementById('screen-resultados-menu'),
      resultadosGeral: document.getElementById('screen-resultados-geral'),
      resultadosAcademias: document.getElementById('screen-resultados-academias'),
      resultadosAcademiaDetalhe: document.getElementById('screen-resultados-academia-detalhe')
    },

    // menu votação
    btnBackHomeVotacao: document.getElementById('btn-back-home-votacao'),
    btnOpenVotacaoGeral: document.getElementById('btn-open-votacao-geral'),
    btnOpenVotacaoAcademia: document.getElementById('btn-open-votacao-academia'),

    // hub
    btnBackHome: document.getElementById('btn-back-home'),
    btnOpenCandidatosMenu: document.getElementById('btn-open-candidatos-menu'),
    btnOpenVotacao: document.getElementById('btn-open-votacao'),
    btnOpenResultados: document.getElementById('btn-open-resultados'),

    // candidatos menu
    btnBackHubCandMenu: document.getElementById('btn-back-hub-cand-menu'),
    btnCandidatosGeral: document.getElementById('btn-candidatos-geral'),
    btnCandidatosAcademia: document.getElementById('btn-candidatos-academia'),

    // candidatos por academia (lista + criar academia)
    btnBackCandMenu: document.getElementById('btn-back-cand-menu'),
    btnRefreshAcademiasCand: document.getElementById('btn-refresh-academias-cand'),
    academiasCandCount: document.getElementById('academias-cand-count'),
    candAcademySearch: document.getElementById('cand-academy-search'),
    candAcademyList: document.getElementById('cand-academy-list'),
    formAcademia: document.getElementById('form-academia'),
    acadNome: document.getElementById('acad-nome'),
    acadCidade: document.getElementById('acad-cidade'),
    acadEstado: document.getElementById('acad-estado'),
    acadFoto: document.getElementById('acad-foto'),
    acadFotoPreviewWrap: document.getElementById('acad-foto-preview-wrap'),
    acadFotoPreview: document.getElementById('acad-foto-preview'),
    btnRemoveAcadFoto: document.getElementById('btn-remove-acad-foto'),
    acadFeedback: document.getElementById('acad-feedback'),
    btnSalvarAcademia: document.getElementById('btn-salvar-academia'),

    // candidatos (geral ou academia selecionada)
    btnBackCandidatos: document.getElementById('btn-back-candidatos'),
    candidatosEyebrow: document.getElementById('candidatos-eyebrow'),
    candidatosScreenTitle: document.getElementById('candidatos-screen-title'),
    candidatosScreenDesc: document.getElementById('candidatos-screen-desc'),
    btnRefreshCandidatos: document.getElementById('btn-refresh-candidatos'),
    candidatosCount: document.getElementById('candidatos-count'),
    candidatosList: document.getElementById('candidatos-list'),
    formCandidato: document.getElementById('form-candidato'),
    candFormHint: document.getElementById('cand-form-hint'),
    candAcademiaLock: document.getElementById('cand-academia-lock'),
    candNome: document.getElementById('cand-nome'),
    candApelido: document.getElementById('cand-apelido'),
    candModalidade: document.getElementById('cand-modalidade'),
    fieldCandAcademia: document.getElementById('field-cand-academia'),
    candAcademia: document.getElementById('cand-academia'),
    candFoto: document.getElementById('cand-foto'),
    fotoPreviewWrap: document.getElementById('foto-preview-wrap'),
    fotoPreview: document.getElementById('foto-preview'),
    btnRemoveFoto: document.getElementById('btn-remove-foto'),
    candFeedback: document.getElementById('cand-feedback'),
    btnSalvarCandidato: document.getElementById('btn-salvar-candidato'),

    // votar por academia (lista de academias)
    btnBackHubVotarAcad: document.getElementById('btn-back-hub-votar-acad'),
    btnRefreshVotarAcademias: document.getElementById('btn-refresh-votar-academias'),
    votarAcademiasCount: document.getElementById('votar-academias-count'),
    votarAcademySearch: document.getElementById('votar-academy-search'),
    votarAcademyList: document.getElementById('votar-academy-list'),

    // votar (geral ou academia selecionada)
    btnBackVotar: document.getElementById('btn-back-votar'),
    votarEyebrow: document.getElementById('votar-eyebrow'),
    votarScreenTitle: document.getElementById('votar-screen-title'),
    votarScreenDesc: document.getElementById('votar-screen-desc'),
    btnRefreshVotos: document.getElementById('btn-refresh-votos'),
    voteStatus: document.getElementById('vote-status'),
    votarList: document.getElementById('votar-list'),

    // resultados menu
    btnBackHubResultados: document.getElementById('btn-back-hub-resultados'),
    btnResultadosGeral: document.getElementById('btn-resultados-geral'),
    btnResultadosAcademias: document.getElementById('btn-resultados-academias'),

    // resultados geral
    btnBackResultadosMenu1: document.getElementById('btn-back-resultados-menu-1'),
    btnRefreshResultadosGeral: document.getElementById('btn-refresh-resultados-geral'),
    resultadosGeralStatus: document.getElementById('resultados-geral-status'),
    rankingGeralCount: document.getElementById('ranking-geral-count'),
    rankingGeral: document.getElementById('ranking-geral'),

    // resultados por academias
    btnBackResultadosMenu2: document.getElementById('btn-back-resultados-menu-2'),
    btnRefreshResultadosAcademias: document.getElementById('btn-refresh-resultados-academias'),
    resultadosAcademiasCount: document.getElementById('resultados-academias-count'),
    resultadosAcademySearch: document.getElementById('resultados-academy-search'),
    resultadosAcademyList: document.getElementById('resultados-academy-list'),

    // resultados academia detalhe
    btnBackResultadosAcademias: document.getElementById('btn-back-resultados-academias'),
    btnRefreshResultadosAcademia: document.getElementById('btn-refresh-resultados-academia'),
    resultadosAcademiaTitle: document.getElementById('resultados-academia-title'),
    resultadosAcademiaDesc: document.getElementById('resultados-academia-desc'),
    resultadosAcademiaStatus: document.getElementById('resultados-academia-status'),
    rankingAcademiaPanelTitle: document.getElementById('ranking-academia-panel-title'),
    rankingAcademiaCount: document.getElementById('ranking-academia-count'),
    rankingAcademia: document.getElementById('ranking-academia')
  };

  // ------------------------------------
  // Utilitários
  // ------------------------------------
  function showScreen(name) {
    if (isVotingClosed() && !isResultadosScreen(name)) {
      name = 'resultadosMenu';
    }
    state.activeScreen = name;
    Object.keys(dom.screens).forEach(function (key) {
      if (dom.screens[key]) dom.screens[key].hidden = key !== name;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setFeedback(el, message, type) {
    if (!el) return;
    el.textContent = message || '';
    el.className = 'feedback' + (type ? ' ' + type : '');
  }

  function setStatusBar(el, message, type) {
    if (!el) return;
    el.textContent = message || '';
    el.className = 'vote-status' + (type ? ' ' + type : '');
    el.hidden = !message;
  }

  function setVoteStatus(message, type) {
    setStatusBar(dom.voteStatus, message, type);
  }

  function friendlyError(err) {
    const msg = String((err && (err.message || err.details || err.hint)) || '').trim();
    if (/relation .*ts_academias.* does not exist/i.test(msg)) {
      return 'a tabela de academias não existe ainda. Rode o supabase-setup.sql atualizado no Supabase.';
    }
    if (/column .*academia_id.* does not exist/i.test(msg)) {
      return 'o banco está desatualizado (falta academia_id). Rode o supabase-setup.sql atualizado no Supabase.';
    }
    return msg || 'erro desconhecido.';
  }

  function isUniqueViolation(err) {
    const code = String(err && err.code || '');
    const msg = String(err && err.message || '').toLowerCase();
    return code === '23505' || msg.includes('duplicate key') || msg.includes('unique');
  }

  function normalizeText(value) {
    return String(value || '').trim().replace(/\s+/g, ' ');
  }

  function fileExt(name) {
    const m = String(name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
    return m ? m[1] : 'jpg';
  }

  function fmtDate(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function isAcademiaScope() {
    return state.scope === 'academia';
  }

  function getAcademiaById(id) {
    if (!id) return null;
    return state.academias.find(function (a) { return a.id === id; }) || null;
  }

  function getSelectedAcademia() {
    return getAcademiaById(state.selectedAcademiaId);
  }

  function pollAcademia(id) {
    return 'academia-' + id;
  }

  function getCurrentPoll() {
    if (isAcademiaScope() && state.selectedAcademiaId) return pollAcademia(state.selectedAcademiaId);
    return POLL_GERAL;
  }

  function getVisibleCandidatos() {
    if (!isAcademiaScope()) return state.candidatos.slice();
    if (!state.selectedAcademiaId) return [];
    return state.candidatos.filter(function (c) { return c.academia_id === state.selectedAcademiaId; });
  }

  function countAthletesInAcademia(academiaId) {
    return state.candidatos.filter(function (c) { return c.academia_id === academiaId; }).length;
  }

  // ------------------------------------
  // Supabase
  // ------------------------------------
  function hasConfig() {
    return !!(config.url && config.anonKey &&
      !/COLE_AQUI/i.test(config.url) && !/COLE_AQUI/i.test(config.anonKey));
  }

  function createClient() {
    if (!hasConfig()) {
      console.warn('[treino-secreto] Supabase não configurado.');
      return null;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      console.error('[treino-secreto] Biblioteca Supabase não carregou.');
      return null;
    }
    return window.supabase.createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  async function getSession() {
    const { data, error } = await state.client.auth.getSession();
    if (error) throw error;
    return data.session || null;
  }

  function setUser(user) {
    state.user = user || null;
    if (state.user) {
      const label = state.user.email || (state.user.user_metadata && state.user.user_metadata.name) || 'Conectado';
      dom.userLabel.textContent = label;
      dom.userLabel.title = label;
      dom.btnAuth.textContent = 'Sair';
      dom.btnAuth.dataset.action = 'logout';
    } else {
      dom.userLabel.textContent = 'Não conectado';
      dom.userLabel.title = '';
      dom.btnAuth.textContent = 'Entrar com Google';
      dom.btnAuth.dataset.action = 'login';
    }
  }

  async function signInWithGoogle() {
    if (!state.client) {
      alert('Configure o Supabase em supabase-config.js para entrar com Google.');
      return;
    }
    dom.btnAuth.disabled = true;
    try {
      const { error } = await state.client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname }
      });
      if (error) throw error;
    } catch (err) {
      console.error('[treino-secreto] login google', err);
      alert('Não foi possível entrar com Google: ' + friendlyError(err));
      dom.btnAuth.disabled = false;
    }
  }

  async function signOut() {
    if (!state.client) return;
    dom.btnAuth.disabled = true;
    try {
      const { error } = await state.client.auth.signOut();
      if (error) throw error;
    } catch (err) {
      console.warn('[treino-secreto] logout', err);
    } finally {
      setUser(null);
      state.myVote = null;
      state.voteConfirmation = null;
      renderVotar();
      dom.btnAuth.disabled = false;
    }
  }

  async function ensureLoggedIn() {
    if (state.user) return true;
    const ok = confirm('Para continuar, você precisa entrar com sua conta Google. Deseja entrar agora?');
    if (ok) await signInWithGoogle();
    return false;
  }

  // ------------------------------------
  // Dados
  // ------------------------------------
  async function loadAcademias() {
    if (!state.client) {
      state.academias = [];
      return;
    }
    const { data, error } = await state.client
      .from('ts_academias')
      .select('id, created_at, nome, cidade, estado, foto_url')
      .order('nome', { ascending: true });
    if (error) throw error;
    state.academias = Array.isArray(data) ? data : [];
    if (state.selectedAcademiaId && !state.academias.some(function (a) { return a.id === state.selectedAcademiaId; })) {
      state.selectedAcademiaId = null;
    }
    if (state.rankingAcademiaId && !state.academias.some(function (a) { return a.id === state.rankingAcademiaId; })) {
      state.rankingAcademiaId = null;
    }
  }

  async function loadCandidatos() {
    if (!state.client) {
      state.candidatos = [];
      return;
    }
    const { data, error } = await state.client
      .from('ts_candidatos')
      .select('id, created_at, nome, apelido, modalidade, academia, academia_id, foto_url')
      .order('apelido', { ascending: true });
    if (error) throw error;
    state.candidatos = Array.isArray(data) ? data : [];
  }

  async function fetchCounts(poll) {
    const { data, error } = await state.client.rpc('ts_contagem_votos', { p_enquete: poll });
    if (error) throw error;
    const map = {};
    (Array.isArray(data) ? data : []).forEach(function (row) {
      map[row.candidato_id] = Number(row.total_votos) || 0;
    });
    return map;
  }

  async function loadCounts() {
    if (!state.client) {
      state.counts = {};
      return;
    }
    state.counts = await fetchCounts(getCurrentPoll());
  }

  async function loadMyVote() {
    state.myVote = null;
    if (!state.client || !state.user) return;
    const poll = getCurrentPoll();
    const { data, error } = await state.client.rpc('ts_meu_voto', { p_enquete: poll });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    state.myVote = row && row.candidato_id ? row : null;
  }

  async function refreshAll() {
    if (!state.client) return;
    const seq = ++state.dataSeq;
    state.loading = true;
    try {
      await Promise.all([loadAcademias(), loadCandidatos(), loadCounts(), loadMyVote()]);
      if (seq !== state.dataSeq) return;
      renderAll();
    } catch (err) {
      if (seq !== state.dataSeq) return;
      console.error('[treino-secreto] refreshAll', err);
      const errMsg = escapeHtml(friendlyError(err));
      dom.candidatosList.innerHTML = '<p class="empty">Erro ao carregar: ' + errMsg + '</p>';
      dom.votarList.innerHTML = '<p class="empty">Erro ao carregar: ' + errMsg + '</p>';
      setVoteStatus('Não foi possível carregar a votação. ' + friendlyError(err), 'warn');
    } finally {
      if (seq === state.dataSeq) state.loading = false;
    }
  }

  async function refreshVoteData() {
    if (!state.client) return;
    const seq = ++state.dataSeq;
    state.loading = true;
    try {
      await Promise.all([loadCandidatos(), loadCounts(), loadMyVote()]);
      if (seq !== state.dataSeq) return;
      renderCandidatos();
      renderVotar();
      updateCandidatosUI();
      updateVotarUI();
    } catch (err) {
      if (seq !== state.dataSeq) return;
      console.error('[treino-secreto] refreshVoteData', err);
      setVoteStatus('Não foi possível carregar a votação. ' + friendlyError(err), 'warn');
    } finally {
      if (seq === state.dataSeq) state.loading = false;
    }
  }

  async function refreshAcademiasAndCandidatos() {
    if (!state.client) return;
    const seq = ++state.dataSeq;
    try {
      await Promise.all([loadAcademias(), loadCandidatos()]);
      if (seq !== state.dataSeq) return;
      renderAllAcademyLists();
    } catch (err) {
      if (seq !== state.dataSeq) return;
      console.error('[treino-secreto] refreshAcademiasAndCandidatos', err);
      const errHtml = '<p class="empty">Erro ao carregar academias: ' + escapeHtml(friendlyError(err)) + '</p>';
      dom.candAcademyList.innerHTML = errHtml;
      dom.votarAcademyList.innerHTML = errHtml;
      dom.resultadosAcademyList.innerHTML = errHtml;
    }
  }

  async function refreshResultadosGeral() {
    if (!state.client) {
      renderResultadosGeral();
      return;
    }
    const seq = ++state.rankingSeq;
    try {
      const results = await Promise.all([loadCandidatos(), fetchCounts(POLL_GERAL)]);
      if (seq !== state.rankingSeq) return;
      state.countsGeral = results[1];
      renderResultadosGeral();
    } catch (err) {
      if (seq !== state.rankingSeq) return;
      console.error('[treino-secreto] refreshResultadosGeral', err);
      setStatusBar(dom.resultadosGeralStatus, 'Não foi possível carregar o ranking geral. ' + friendlyError(err), 'warn');
    }
  }

  async function refreshResultadosAcademia(academiaId) {
    if (!state.client || !academiaId) {
      renderResultadosAcademiaDetalhe();
      return;
    }
    const seq = ++state.rankingSeq;
    try {
      const results = await Promise.all([loadAcademias(), loadCandidatos(), fetchCounts(pollAcademia(academiaId))]);
      if (seq !== state.rankingSeq) return;
      state.rankingCounts = results[2];
      renderResultadosAcademiaDetalhe();
    } catch (err) {
      if (seq !== state.rankingSeq) return;
      console.error('[treino-secreto] refreshResultadosAcademia', err);
      setStatusBar(dom.resultadosAcademiaStatus, 'Não foi possível carregar o ranking da academia. ' + friendlyError(err), 'warn');
    }
  }

  // ------------------------------------
  // Render
  // ------------------------------------
  function totalVotesAll() {
    return Object.keys(state.counts).reduce(function (sum, k) { return sum + (Number(state.counts[k]) || 0); }, 0);
  }

  function candidatePhotoHtml(c, extraClass) {
    const cls = extraClass || 'cand-foto';
    if (c.foto_url) {
      return '<img class="' + cls + '" src="' + escapeHtml(c.foto_url) + '" alt="Foto de ' + escapeHtml(c.apelido) + '" loading="lazy">';
    }
    const initial = (c.apelido || '?').trim().charAt(0).toUpperCase() || '?';
    return '<div class="cand-foto-placeholder" aria-hidden="true">' + escapeHtml(initial) + '</div>';
  }

  function candidateMetaHtml(c) {
    const tags = [];
    if (c.modalidade) tags.push('<span class="meta-tag">' + escapeHtml(c.modalidade) + '</span>');
    if (c.academia) tags.push('<span class="meta-tag">' + escapeHtml(c.academia) + '</span>');
    return tags.length ? '<div class="cand-meta">' + tags.join('') + '</div>' : '';
  }

  function academyMetaText(a) {
    const parts = [];
    if (a.cidade) parts.push(a.cidade);
    if (a.estado) parts.push(a.estado);
    return parts.join(' / ');
  }

  function renderAcademyButtons(container, countEl, searchQuery, emptyMessage) {
    const list = state.academias.slice();
    if (countEl) countEl.textContent = String(list.length);

    if (!state.client) {
      container.innerHTML = '<p class="empty">Configure o Supabase em <code>supabase-config.js</code> para carregar academias.</p>';
      return;
    }

    const q = normalizeText(searchQuery).toLowerCase();
    const filtered = !q ? list : list.filter(function (a) {
      const hay = (String(a.nome || '') + ' ' + String(a.cidade || '') + ' ' + String(a.estado || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (!filtered.length) {
      const msg = list.length ? 'Nenhuma academia encontrada para essa busca.' : emptyMessage;
      container.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
      return;
    }

    container.innerHTML = filtered.map(function (a) {
      const loc = academyMetaText(a);
      const totalAtletas = countAthletesInAcademia(a.id);
      const atletaTxt = totalAtletas + (totalAtletas === 1 ? ' atleta' : ' atletas');
      const meta = loc ? (loc + ' • ' + atletaTxt) : atletaTxt;
      const initial = (a.nome || '?').trim().charAt(0).toUpperCase() || '?';
      const logo = a.foto_url
        ? '<img class="academy-item-logo" src="' + escapeHtml(a.foto_url) + '" alt="Logo de ' + escapeHtml(a.nome) + '" loading="lazy">'
        : '<div class="academy-item-logo-placeholder" aria-hidden="true">' + escapeHtml(initial) + '</div>';
      return '<button type="button" class="academy-item" data-academia-id="' + escapeHtml(a.id) + '">' +
        logo +
        '<div class="academy-item-body">' +
          '<p class="academy-item-name">' + escapeHtml(a.nome) + '</p>' +
          '<p class="academy-item-meta">' + escapeHtml(meta) + '</p>' +
        '</div>' +
        '<span class="academy-item-arrow" aria-hidden="true">→</span>' +
      '</button>';
    }).join('');
  }

  function renderAllAcademyLists() {
    renderAcademyButtons(
      dom.candAcademyList,
      dom.academiasCandCount,
      state.candAcademySearch,
      'Nenhuma academia cadastrada ainda. Cadastre a primeira ao lado!'
    );
    renderAcademyButtons(
      dom.votarAcademyList,
      dom.votarAcademiasCount,
      state.votarAcademySearch,
      'Nenhuma academia cadastrada ainda. Cadastre uma em Candidatos > Por academia.'
    );
    renderAcademyButtons(
      dom.resultadosAcademyList,
      dom.resultadosAcademiasCount,
      state.resultadosAcademySearch,
      'Nenhuma academia cadastrada ainda.'
    );
  }

  function updateCandidatosUI() {
    if (isAcademiaScope()) {
      const acad = getSelectedAcademia();
      const acadNome = acad ? acad.nome : 'Academia';
      const meta = acad ? academyMetaText(acad) : '';
      dom.candidatosEyebrow.textContent = 'Candidatos • Por academia';
      dom.candidatosScreenTitle.textContent = acadNome;
      dom.candidatosScreenDesc.textContent = acad
        ? ('Atletas da academia ' + acad.nome + (meta ? ' (' + meta + ')' : '') + '. Cadastre novos atletas abaixo.')
        : 'Selecione uma academia para ver seus atletas.';

      if (acad) {
        dom.fieldCandAcademia.hidden = true;
        dom.candAcademia.value = acad.nome;
        dom.candAcademiaLock.hidden = false;
        dom.candAcademiaLock.innerHTML = 'Este atleta será vinculado à academia: <strong>' + escapeHtml(acad.nome) + '</strong>';
        dom.candFormHint.textContent = 'Entre com sua conta Google para cadastrar. O atleta será vinculado a esta academia.';
        dom.btnSalvarCandidato.disabled = false;
      } else {
        dom.fieldCandAcademia.hidden = true;
        dom.candAcademia.value = '';
        dom.candAcademiaLock.hidden = false;
        dom.candAcademiaLock.innerHTML = 'Selecione uma academia para cadastrar atletas.';
        dom.candFormHint.textContent = 'Selecione uma academia antes de cadastrar.';
        dom.btnSalvarCandidato.disabled = true;
      }
    } else {
      dom.candidatosEyebrow.textContent = 'Candidatos';
      dom.candidatosScreenTitle.textContent = 'Geral';
      dom.candidatosScreenDesc.textContent = 'Lista de candidatos gerais. Você também pode cadastrar novos atletas.';
      dom.fieldCandAcademia.hidden = false;
      dom.candAcademiaLock.hidden = true;
      dom.candAcademiaLock.textContent = '';
      dom.candFormHint.textContent = 'Entre com sua conta Google para cadastrar. O apelido é obrigatório.';
      dom.btnSalvarCandidato.disabled = false;
    }
  }

  function updateVotarUI() {
    if (isAcademiaScope()) {
      const acad = getSelectedAcademia();
      const acadNome = acad ? acad.nome : 'Academia';
      dom.votarEyebrow.textContent = 'Votação por Academia';
      dom.votarScreenTitle.textContent = acadNome;
      dom.votarScreenDesc.innerHTML = acad
        ? 'Escolha um atleta da academia <strong>' + escapeHtml(acad.nome) + '</strong>. <strong>1 voto por conta Google.</strong>'
        : 'Selecione uma academia para votar.';
    } else {
      dom.votarEyebrow.textContent = 'Melhores do ano 2026';
      dom.votarScreenTitle.textContent = 'Votação Geral';
      dom.votarScreenDesc.innerHTML = 'Escolha um candidato geral. <strong>1 voto por conta Google.</strong>';
    }
  }

  function renderCandidatos() {
    if (!state.client) {
      dom.candidatosCount.textContent = '0';
      dom.candidatosList.innerHTML = '<p class="empty">Configure o Supabase em <code>supabase-config.js</code> para ativar cadastro e votação.</p>';
      return;
    }

    const list = getVisibleCandidatos();
    dom.candidatosCount.textContent = String(list.length);
    if (!list.length) {
      const msg = isAcademiaScope()
        ? (state.selectedAcademiaId
            ? 'Nenhum atleta cadastrado nesta academia ainda. Seja o primeiro!'
            : 'Selecione uma academia para ver seus atletas.')
        : 'Nenhum candidato cadastrado ainda. Seja o primeiro!';
      dom.candidatosList.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
      return;
    }
    dom.candidatosList.innerHTML = list.map(function (c) {
      const nomeLine = c.nome ? '<p class="cand-nome">' + escapeHtml(c.nome) + '</p>' : '';
      return '<article class="candidato-card">' +
        candidatePhotoHtml(c, 'cand-foto') +
        '<div class="cand-body">' +
          '<p class="cand-apelido">' + escapeHtml(c.apelido) + '</p>' +
          nomeLine +
          candidateMetaHtml(c) +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderVotar() {
    const list = getVisibleCandidatos().slice().sort(function (a, b) {
      return String(a.apelido || '').localeCompare(String(b.apelido || ''), 'pt-BR');
    });

    const conf = state.voteConfirmation;
    const activeConf = (conf && state.myVote && conf.poll === getCurrentPoll() && conf.candidatoId === state.myVote.candidato_id)
      ? conf
      : null;

    if (!state.client) {
      setVoteStatus('Configure o Supabase em supabase-config.js para carregar candidatos e votar.', 'warn');
    } else if (isAcademiaScope() && !state.selectedAcademiaId) {
      setVoteStatus('Selecione uma academia para votar.', 'warn');
    } else if (!state.user) {
      setVoteStatus('Entre com sua conta Google para votar. É permitido apenas 1 voto por conta nesta votação.', 'warn');
    } else if (state.myVote) {
      const voted = list.find(function (c) { return c.id === state.myVote.candidato_id; });
      const nome = voted ? voted.apelido : 'seu candidato';
      const quando = fmtDate(state.myVote.created_at);
      if (activeConf) {
        setVoteStatus('Voto confirmado em "' + activeConf.nome + '"!' + (quando ? ' Registrado em ' + quando + '.' : ''), 'voted');
      } else {
        setVoteStatus('Você já votou em "' + nome + '"' + (quando ? ' (' + quando + ')' : '') + '. Cada conta Google pode votar apenas uma vez nesta votação.', 'voted');
      }
    } else {
      setVoteStatus('Você ainda não votou nesta votação. Escolha seu candidato — o voto é único por conta Google.', '');
    }

    if (!state.client) {
      dom.votarList.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      return;
    }

    if (!list.length) {
      const msg = isAcademiaScope()
        ? (state.selectedAcademiaId
            ? 'Nenhum atleta cadastrado nesta academia ainda. Cadastre em Candidatos > Por academia.'
            : 'Selecione uma academia para ver os atletas.')
        : 'Nenhum candidato cadastrado ainda. Cadastre um candidato em Candidatos > Geral.';
      dom.votarList.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
      return;
    }

    dom.votarList.innerHTML = list.map(function (c, index) {
      const isMine = !!(state.myVote && state.myVote.candidato_id === c.id);
      const isJustVoted = !!(activeConf && activeConf.candidatoId === c.id);
      const nomeLine = c.nome ? '<p class="cand-nome">' + escapeHtml(c.nome) + '</p>' : '';

      let actionHtml = '';
      if (state.myVote) {
        actionHtml = isMine
          ? '<span class="vote-badge">Seu voto</span>'
          : '<span class="muted small">—</span>';
      } else {
        actionHtml = '<button class="btn btn-primary btn-small vote-btn" type="button" data-vote-id="' + escapeHtml(c.id) + '">Votar</button>';
      }

      return '<article class="vote-card' + (isMine ? ' is-voted' : '') + '">' +
        '<div class="vote-rank">#' + (index + 1) + '</div>' +
        candidatePhotoHtml(c, 'cand-foto') +
        '<div class="cand-body">' +
          '<p class="cand-apelido">' + escapeHtml(c.apelido) + '</p>' +
          nomeLine +
          candidateMetaHtml(c) +
        '</div>' +
        '<div class="vote-action">' +
          actionHtml +
        '</div>' +
      '</article>';
    }).join('');
  }

  function rankingRowHtml(c, index, counts) {
    const votos = Number(counts[c.id]) || 0;
    const nomeLine = c.nome ? '<p class="cand-nome">' + escapeHtml(c.nome) + '</p>' : '';
    const topClass = index < 3 ? ' is-top-' + (index + 1) : '';
    return '<article class="ranking-row' + topClass + '">' +
      '<div class="ranking-pos">' + (index + 1) + 'º</div>' +
      candidatePhotoHtml(c, 'cand-foto') +
      '<div class="ranking-body">' +
        '<p class="cand-apelido">' + escapeHtml(c.apelido) + '</p>' +
        nomeLine +
        candidateMetaHtml(c) +
      '</div>' +
      '<div class="ranking-votos">' +
        '<p class="ranking-votos-num">' + votos + '</p>' +
        '<p class="ranking-votos-label">' + (votos === 1 ? 'voto' : 'votos') + '</p>' +
      '</div>' +
    '</article>';
  }

  function renderRankingBlock(container, candidatos, counts, emptyMessage) {
    const list = candidatos.filter(function (c) {
      return (Number(counts[c.id]) || 0) > 0;
    }).slice().sort(function (a, b) {
      const va = Number(counts[a.id]) || 0;
      const vb = Number(counts[b.id]) || 0;
      if (vb !== va) return vb - va;
      return String(a.apelido || '').localeCompare(String(b.apelido || ''), 'pt-BR');
    });
    if (!list.length) {
      container.innerHTML = '<p class="empty">' + escapeHtml(emptyMessage) + '</p>';
      return;
    }
    container.innerHTML = list.map(function (c, index) { return rankingRowHtml(c, index, counts); }).join('');
  }

  function renderResultadosGeral() {
    if (!state.client) {
      setStatusBar(dom.resultadosGeralStatus, 'Configure o Supabase em supabase-config.js para carregar os resultados.', 'warn');
      dom.rankingGeralCount.textContent = '0';
      dom.rankingGeral.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      return;
    }

    const totalGeral = Object.keys(state.countsGeral).reduce(function (sum, k) {
      return sum + (Number(state.countsGeral[k]) || 0);
    }, 0);
    const votados = state.candidatos.filter(function (c) { return (Number(state.countsGeral[c.id]) || 0) > 0; });
    setStatusBar(dom.resultadosGeralStatus, 'Ranking geral: ' + totalGeral + (totalGeral === 1 ? ' voto computado' : ' votos computados') + '.', '');
    dom.rankingGeralCount.textContent = String(votados.length);
    renderRankingBlock(dom.rankingGeral, state.candidatos, state.countsGeral, 'Nenhum candidato com votos ainda.');
  }

  function renderResultadosAcademiaDetalhe() {
    const acad = getAcademiaById(state.rankingAcademiaId);
    if (acad) {
      const meta = academyMetaText(acad);
      dom.resultadosAcademiaTitle.textContent = acad.nome;
      dom.resultadosAcademiaDesc.textContent = 'Ranking dos atletas' + (meta ? ' (' + meta + ')' : '') + ' por ordem de votação.';
      dom.rankingAcademiaPanelTitle.textContent = 'Atletas — ' + acad.nome;
    } else {
      dom.resultadosAcademiaTitle.textContent = 'Ranking da Academia';
      dom.resultadosAcademiaDesc.textContent = 'Classificação dos atletas por ordem de votação.';
      dom.rankingAcademiaPanelTitle.textContent = 'Atletas';
    }

    if (!state.client) {
      setStatusBar(dom.resultadosAcademiaStatus, 'Configure o Supabase em supabase-config.js para carregar os resultados.', 'warn');
      dom.rankingAcademiaCount.textContent = '0';
      dom.rankingAcademia.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      return;
    }

    if (!acad) {
      setStatusBar(dom.resultadosAcademiaStatus, 'Academia não encontrada.', 'warn');
      dom.rankingAcademiaCount.textContent = '0';
      dom.rankingAcademia.innerHTML = '<p class="empty">Selecione uma academia para ver o ranking.</p>';
      return;
    }

    const totalAcad = Object.keys(state.rankingCounts).reduce(function (sum, k) {
      return sum + (Number(state.rankingCounts[k]) || 0);
    }, 0);
    setStatusBar(dom.resultadosAcademiaStatus, acad.nome + ': ' + totalAcad + (totalAcad === 1 ? ' voto computado' : ' votos computados') + '.', '');
    const atletas = state.candidatos.filter(function (c) { return c.academia_id === acad.id; });
    const votados = atletas.filter(function (c) { return (Number(state.rankingCounts[c.id]) || 0) > 0; });
    dom.rankingAcademiaCount.textContent = String(votados.length);
    renderRankingBlock(dom.rankingAcademia, atletas, state.rankingCounts, 'Nenhum atleta com votos nesta academia ainda.');
  }

  function renderResultadosOnly() {
    const encerrado = isVotingClosed();
    const botoes = [
      dom.btnOpenMelhores,
      dom.btnOpenCandidatosTop,
      dom.btnAuth,
      dom.btnBackHomeVotacao,
      dom.btnOpenVotacaoGeral,
      dom.btnOpenVotacaoAcademia,
      dom.btnBackHome,
      dom.btnOpenCandidatosMenu,
      dom.btnOpenVotacao,
      dom.btnOpenResultados,
      dom.btnBackHubCandMenu,
      dom.btnCandidatosGeral,
      dom.btnCandidatosAcademia,
      dom.btnBackCandMenu,
      dom.btnRefreshAcademiasCand,
      dom.btnSalvarAcademia,
      dom.btnBackCandidatos,
      dom.btnRefreshCandidatos,
      dom.btnSalvarCandidato,
      dom.btnBackHubVotarAcad,
      dom.btnRefreshVotarAcademias,
      dom.btnBackVotar,
      dom.btnRefreshVotos,
      dom.btnBackHubResultados
    ];
    botoes.forEach(function (btn) { if (btn) btn.hidden = encerrado; });
    document.querySelectorAll('[data-vote-id]').forEach(function (btn) { btn.disabled = encerrado; });
    if (dom.userLabel) dom.userLabel.hidden = encerrado;
  }

  function renderAll() {
    renderResultadosOnly();
    renderAllAcademyLists();
    updateCandidatosUI();
    updateVotarUI();
    renderCandidatos();
    renderVotar();
    if (state.activeScreen === 'resultadosGeral') renderResultadosGeral();
    if (state.activeScreen === 'resultadosAcademiaDetalhe') renderResultadosAcademiaDetalhe();
  }

  // ------------------------------------
  // Navegação
  // ------------------------------------
  function openCandidatosGeral() {
    state.scope = 'geral';
    state.selectedAcademiaId = null;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    setFeedback(dom.candFeedback, '');
    showScreen('candidatos');
    updateCandidatosUI();
    renderCandidatos();
    refreshVoteData();
  }

  function openCandidatosAcademias() {
    setFeedback(dom.acadFeedback, '');
    showScreen('candidatosAcademias');
    renderAllAcademyLists();
    refreshAcademiasAndCandidatos();
  }

  function openCandidatosAcademiaDetalhe(academiaId) {
    state.scope = 'academia';
    state.selectedAcademiaId = academiaId;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    setFeedback(dom.candFeedback, '');
    showScreen('candidatos');
    updateCandidatosUI();
    renderCandidatos();
    refreshVoteData();
  }

  function openVotacaoGeral() {
    state.scope = 'geral';
    state.selectedAcademiaId = null;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    showScreen('votar');
    updateVotarUI();
    renderVotar();
    refreshVoteData();
  }

  function openVotacaoAcademias() {
    showScreen('votarAcademias');
    renderAllAcademyLists();
    refreshAcademiasAndCandidatos();
  }

  function openVotacaoAcademiaDetalhe(academiaId) {
    state.scope = 'academia';
    state.selectedAcademiaId = academiaId;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    showScreen('votar');
    updateVotarUI();
    renderVotar();
    refreshVoteData();
  }

  function openResultadosMenu() {
    showScreen('resultadosMenu');
  }

  function openResultadosGeral() {
    showScreen('resultadosGeral');
    renderResultadosGeral();
    refreshResultadosGeral();
  }

  function openResultadosAcademias() {
    showScreen('resultadosAcademias');
    renderAllAcademyLists();
    refreshAcademiasAndCandidatos();
  }

  function openResultadosAcademiaDetalhe(academiaId) {
    state.rankingAcademiaId = academiaId;
    state.rankingCounts = {};
    showScreen('resultadosAcademiaDetalhe');
    renderResultadosAcademiaDetalhe();
    refreshResultadosAcademia(academiaId);
  }

  // ------------------------------------
  // Ações: academia / candidato / voto
  // ------------------------------------
  async function handleSaveAcademia(event) {
    event.preventDefault();
    setFeedback(dom.acadFeedback, '');

    if (!state.client) {
      setFeedback(dom.acadFeedback, 'Configure o Supabase em supabase-config.js antes de cadastrar.', 'error');
      return;
    }
    if (!state.user) {
      setFeedback(dom.acadFeedback, 'Entre com sua conta Google para cadastrar uma academia.', 'error');
      await ensureLoggedIn();
      return;
    }

    const nome = normalizeText(dom.acadNome.value);
    const cidade = normalizeText(dom.acadCidade.value);
    const estado = normalizeText(dom.acadEstado.value);
    const file = dom.acadFoto.files && dom.acadFoto.files[0];

    if (!nome) {
      setFeedback(dom.acadFeedback, 'O nome da academia é obrigatório.', 'error');
      dom.acadNome.focus();
      return;
    }
    if (nome.length < 2) {
      setFeedback(dom.acadFeedback, 'O nome deve ter pelo menos 2 caracteres.', 'error');
      dom.acadNome.focus();
      return;
    }

    dom.btnSalvarAcademia.disabled = true;
    dom.btnSalvarAcademia.textContent = 'Salvando...';

    try {
      let fotoUrl = null;
      if (file) {
        if (!file.type || !file.type.startsWith('image/')) {
          throw new Error('Selecione um arquivo de imagem válido.');
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error('A logo/foto deve ter no máximo 5 MB.');
        }
        const ext = fileExt(file.name);
        const path = state.user.id + '/' + Date.now() + '-academia-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        const { error: uploadError } = await state.client.storage
          .from(BUCKET)
          .upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
        const { data: pub } = state.client.storage.from(BUCKET).getPublicUrl(path);
        fotoUrl = pub && pub.publicUrl ? pub.publicUrl : null;
      }

      const payload = {
        user_id: state.user.id,
        nome: nome,
        cidade: cidade || null,
        estado: estado || null,
        foto_url: fotoUrl
      };

      const { error } = await state.client.from('ts_academias').insert(payload);
      if (error) throw error;

      dom.formAcademia.reset();
      clearAcadFotoPreview();
      setFeedback(dom.acadFeedback, 'Academia cadastrada com sucesso! Clique nela na lista para ver e cadastrar atletas.', 'success');
      await loadAcademias();
      renderAllAcademyLists();
    } catch (err) {
      console.error('[treino-secreto] salvar academia', err);
      setFeedback(dom.acadFeedback, 'Não foi possível cadastrar: ' + friendlyError(err), 'error');
    } finally {
      dom.btnSalvarAcademia.disabled = false;
      dom.btnSalvarAcademia.textContent = 'Cadastrar academia';
    }
  }

  async function handleSaveCandidato(event) {
    event.preventDefault();
    setFeedback(dom.candFeedback, '');

    if (!state.client) {
      setFeedback(dom.candFeedback, 'Configure o Supabase em supabase-config.js antes de cadastrar.', 'error');
      return;
    }
    if (!state.user) {
      setFeedback(dom.candFeedback, 'Entre com sua conta Google para cadastrar um atleta.', 'error');
      await ensureLoggedIn();
      return;
    }
    if (isAcademiaScope() && !state.selectedAcademiaId) {
      setFeedback(dom.candFeedback, 'Selecione uma academia antes de cadastrar.', 'error');
      return;
    }

    const nome = normalizeText(dom.candNome.value);
    const apelido = normalizeText(dom.candApelido.value);
    const modalidade = normalizeText(dom.candModalidade.value);
    const academiaDigitada = normalizeText(dom.candAcademia.value);
    const file = dom.candFoto.files && dom.candFoto.files[0];

    if (!apelido) {
      setFeedback(dom.candFeedback, 'O apelido é obrigatório.', 'error');
      dom.candApelido.focus();
      return;
    }
    if (apelido.length < 2) {
      setFeedback(dom.candFeedback, 'O apelido deve ter pelo menos 2 caracteres.', 'error');
      dom.candApelido.focus();
      return;
    }

    dom.btnSalvarCandidato.disabled = true;
    dom.btnSalvarCandidato.textContent = 'Salvando...';

    try {
      let fotoUrl = null;
      if (file) {
        if (!file.type || !file.type.startsWith('image/')) {
          throw new Error('Selecione um arquivo de imagem válido.');
        }
        if (file.size > 5 * 1024 * 1024) {
          throw new Error('A foto deve ter no máximo 5 MB.');
        }
        const ext = fileExt(file.name);
        const path = state.user.id + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        const { error: uploadError } = await state.client.storage
          .from(BUCKET)
          .upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
        const { data: pub } = state.client.storage.from(BUCKET).getPublicUrl(path);
        fotoUrl = pub && pub.publicUrl ? pub.publicUrl : null;
      }

      const selected = isAcademiaScope() ? getSelectedAcademia() : null;
      const payload = {
        user_id: state.user.id,
        nome: nome || null,
        apelido: apelido,
        modalidade: modalidade || null,
        academia: selected ? selected.nome : (academiaDigitada || null),
        academia_id: selected ? selected.id : null,
        foto_url: fotoUrl
      };

      const { error } = await state.client.from('ts_candidatos').insert(payload);
      if (error) throw error;

      dom.formCandidato.reset();
      clearFotoPreview();
      setFeedback(dom.candFeedback, 'Atleta cadastrado com sucesso!', 'success');
      await refreshAll();
      updateCandidatosUI();
    } catch (err) {
      console.error('[treino-secreto] salvar candidato', err);
      setFeedback(dom.candFeedback, 'Não foi possível cadastrar: ' + friendlyError(err), 'error');
    } finally {
      updateCandidatosUI();
      dom.btnSalvarCandidato.disabled = false;
      dom.btnSalvarCandidato.textContent = 'Cadastrar atleta';
    }
  }

  async function handleVote(candidatoId) {
    if (isVotingClosed()) {
      setVoteStatus('A votação encerrou após a meia-noite de 24/12/2026. Apenas os resultados estão disponíveis.', 'warn');
      return;
    }
    if (!state.client) {
      alert('Configure o Supabase em supabase-config.js para votar.');
      return;
    }
    if (!state.user) {
      await ensureLoggedIn();
      return;
    }
    if (isAcademiaScope() && !state.selectedAcademiaId) {
      setVoteStatus('Selecione uma academia para votar.', 'warn');
      return;
    }
    if (state.myVote) {
      setVoteStatus('Você já votou nesta votação. Cada conta Google pode votar apenas uma vez.', 'voted');
      renderVotar();
      return;
    }

    const candidato = state.candidatos.find(function (c) { return c.id === candidatoId; });
    const nome = candidato ? candidato.apelido : 'este candidato';
    const poll = getCurrentPoll();
    const acad = isAcademiaScope() ? getSelectedAcademia() : null;
    const scopeName = acad ? (' da academia "' + acad.nome + '"') : ' geral';
    const ok = confirm('Confirmar seu voto' + scopeName + ' em "' + nome + '"?\n\nAtenção: só é permitido 1 voto por conta Google nesta votação e não será possível trocar depois.');
    if (!ok) return;

    dom.votarList.querySelectorAll('[data-vote-id]').forEach(function (btn) { btn.disabled = true; });

    try {
      // Contagem "antes" vem da RPC, logo antes do insert.
      await loadCounts();
      const antes = Number(state.counts[candidatoId]) || 0;

      const { error } = await state.client.from('ts_votos').insert({
        user_id: state.user.id,
        candidato_id: candidatoId,
        enquete: poll
      });
      if (error) throw error;

      // Atualiza imediatamente a contagem e o voto do usuário após confirmar.
      await Promise.all([loadCounts(), loadMyVote()]);
      state.voteConfirmation = {
        nome: nome,
        candidatoId: candidatoId,
        poll: poll
      };
      renderCandidatos();
      renderVotar();
      setVoteStatus('Voto confirmado em "' + nome + '"!', 'voted');
    } catch (err) {
      console.error('[treino-secreto] votar', err);
      if (isUniqueViolation(err)) {
        state.voteConfirmation = null;
        await loadMyVote();
        renderVotar();
        setVoteStatus('Voto duplicado bloqueado: você já votou nesta votação. Cada conta Google pode votar apenas uma vez.', 'voted');
      } else {
        alert('Não foi possível registrar seu voto: ' + friendlyError(err));
        await refreshVoteData();
      }
    }
  }

  // ------------------------------------
  // Prévia de fotos
  // ------------------------------------
  function clearFotoPreview() {
    dom.candFoto.value = '';
    dom.fotoPreview.src = '';
    dom.fotoPreviewWrap.hidden = true;
  }

  function handleFotoChange() {
    const file = dom.candFoto.files && dom.candFoto.files[0];
    if (!file) {
      clearFotoPreview();
      return;
    }
    if (!file.type || !file.type.startsWith('image/')) {
      setFeedback(dom.candFeedback, 'Selecione um arquivo de imagem.', 'error');
      clearFotoPreview();
      return;
    }
    const reader = new FileReader();
    reader.onload = function (e) {
      dom.fotoPreview.src = String(e.target && e.target.result || '');
      dom.fotoPreviewWrap.hidden = !dom.fotoPreview.src;
    };
    reader.readAsDataURL(file);
  }

  function clearAcadFotoPreview() {
    dom.acadFoto.value = '';
    dom.acadFotoPreview.src = '';
    dom.acadFotoPreviewWrap.hidden = true;
  }

  function handleAcadFotoChange() {
    const file = dom.acadFoto.files && dom.acadFoto.files[0];
    if (!file) {
      clearAcadFotoPreview();
      return;
    }
    if (!file.type || !file.type.startsWith('image/')) {
      setFeedback(dom.acadFeedback, 'Selecione um arquivo de imagem.', 'error');
      clearAcadFotoPreview();
      return;
    }
    const reader = new FileReader();
    reader.onload = function (e) {
      dom.acadFotoPreview.src = String(e.target && e.target.result || '');
      dom.acadFotoPreviewWrap.hidden = !dom.acadFotoPreview.src;
    };
    reader.readAsDataURL(file);
  }

  // ------------------------------------
  // Bindings
  // ------------------------------------
  function bindEvents() {
    // Topbar e Home
    dom.btnBrandHome.addEventListener('click', function () { showScreen(isVotingClosed() ? 'resultadosMenu' : 'home'); });
    dom.btnOpenMelhores.addEventListener('click', function () { showScreen('hub'); });
    dom.btnOpenCandidatosTop.addEventListener('click', function () { showScreen('candidatosMenu'); });
    dom.btnOpenResultadosTop.addEventListener('click', openResultadosMenu);

    // Hub (como antes, com Votação em um único botão)
    dom.btnBackHome.addEventListener('click', function () { showScreen('home'); });
    dom.btnOpenCandidatosMenu.addEventListener('click', function () { showScreen('candidatosMenu'); });
    dom.btnOpenVotacao.addEventListener('click', function () { showScreen('votacaoMenu'); });
    dom.btnOpenResultados.addEventListener('click', openResultadosMenu);

    // Menu Votação (Geral / Por Academia)
    dom.btnBackHomeVotacao.addEventListener('click', function () { showScreen('hub'); });
    dom.btnOpenVotacaoGeral.addEventListener('click', openVotacaoGeral);
    dom.btnOpenVotacaoAcademia.addEventListener('click', openVotacaoAcademias);

    // Candidatos Menu (Geral / Por academia)
    dom.btnBackHubCandMenu.addEventListener('click', function () { showScreen('hub'); });
    dom.btnCandidatosGeral.addEventListener('click', openCandidatosGeral);
    dom.btnCandidatosAcademia.addEventListener('click', openCandidatosAcademias);

    // Candidatos > Por academia
    dom.btnBackCandMenu.addEventListener('click', function () { showScreen('candidatosMenu'); });
    dom.btnRefreshAcademiasCand.addEventListener('click', refreshAcademiasAndCandidatos);
    dom.candAcademySearch.addEventListener('input', function () {
      state.candAcademySearch = dom.candAcademySearch.value;
      renderAllAcademyLists();
    });
    dom.candAcademyList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-academia-id]');
      if (!btn) return;
      openCandidatosAcademiaDetalhe(btn.getAttribute('data-academia-id'));
    });
    dom.formAcademia.addEventListener('submit', handleSaveAcademia);
    dom.acadFoto.addEventListener('change', handleAcadFotoChange);
    dom.btnRemoveAcadFoto.addEventListener('click', clearAcadFotoPreview);

    // Candidatos (Geral ou Academia)
    dom.btnBackCandidatos.addEventListener('click', function () {
      if (isAcademiaScope()) openCandidatosAcademias();
      else showScreen('candidatosMenu');
    });
    dom.btnRefreshCandidatos.addEventListener('click', refreshAll);
    dom.formCandidato.addEventListener('submit', handleSaveCandidato);
    dom.candFoto.addEventListener('change', handleFotoChange);
    dom.btnRemoveFoto.addEventListener('click', clearFotoPreview);

    // Votação por academia (lista de academias)
    dom.btnBackHubVotarAcad.addEventListener('click', function () { showScreen('votacaoMenu'); });
    dom.btnRefreshVotarAcademias.addEventListener('click', refreshAcademiasAndCandidatos);
    dom.votarAcademySearch.addEventListener('input', function () {
      state.votarAcademySearch = dom.votarAcademySearch.value;
      renderAllAcademyLists();
    });
    dom.votarAcademyList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-academia-id]');
      if (!btn) return;
      openVotacaoAcademiaDetalhe(btn.getAttribute('data-academia-id'));
    });

    // Votar (Geral ou Academia)
    dom.btnBackVotar.addEventListener('click', function () {
      if (isAcademiaScope()) openVotacaoAcademias();
      else showScreen('votacaoMenu');
    });
    dom.btnRefreshVotos.addEventListener('click', refreshVoteData);
    dom.votarList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-vote-id]');
      if (!btn) return;
      handleVote(btn.getAttribute('data-vote-id'));
    });

    // Resultados Menu (Geral / Por academias)
      dom.btnBackHubResultados.addEventListener('click', function () { showScreen(isVotingClosed() ? 'resultadosMenu' : 'hub'); });
    dom.btnResultadosGeral.addEventListener('click', openResultadosGeral);
    dom.btnResultadosAcademias.addEventListener('click', openResultadosAcademias);

    // Resultados Geral
    dom.btnBackResultadosMenu1.addEventListener('click', openResultadosMenu);
    dom.btnRefreshResultadosGeral.addEventListener('click', refreshResultadosGeral);

    // Resultados Por academias
    dom.btnBackResultadosMenu2.addEventListener('click', openResultadosMenu);
    dom.btnRefreshResultadosAcademias.addEventListener('click', refreshAcademiasAndCandidatos);
    dom.resultadosAcademySearch.addEventListener('input', function () {
      state.resultadosAcademySearch = dom.resultadosAcademySearch.value;
      renderAllAcademyLists();
    });
    dom.resultadosAcademyList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-academia-id]');
      if (!btn) return;
      openResultadosAcademiaDetalhe(btn.getAttribute('data-academia-id'));
    });

    // Resultados Academia Detalhe
    dom.btnBackResultadosAcademias.addEventListener('click', openResultadosAcademias);
    dom.btnRefreshResultadosAcademia.addEventListener('click', function () {
      refreshResultadosAcademia(state.rankingAcademiaId);
    });

    // Auth
    dom.btnAuth.addEventListener('click', function () {
      if (dom.btnAuth.dataset.action === 'logout') signOut();
      else signInWithGoogle();
    });
  }

  // ------------------------------------
  // Init
  // ------------------------------------
  async function init() {
    bindEvents();
    renderResultadosOnly();
    showScreen('home');
    setVoteStatus('Carregando...', '');
    updateCandidatosUI();
    updateVotarUI();

    state.client = createClient();
    if (!state.client) {
      setUser(null);
      renderAll();
      return;
    }

    state.client.auth.onAuthStateChange(function (_event, session) {
      const user = session && session.user ? session.user : null;
      const sameUser = state.user && user && state.user.id === user.id;
      setUser(user);
      if (!user) {
        state.myVote = null;
        state.voteConfirmation = null;
        renderVotar();
        return;
      }
      if (!sameUser || _event === 'SIGNED_IN') {
        loadMyVote().then(function () { renderVotar(); }).catch(function (err) {
          console.warn('[treino-secreto] loadMyVote onAuthStateChange', err);
        });
      }
    });

    try {
      const session = await getSession();
      setUser(session ? session.user : null);
    } catch (err) {
      console.warn('[treino-secreto] getSession', err);
      setUser(null);
    }

    await refreshAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
