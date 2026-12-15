/**
 * Treino Secreto - Melhores do Ano 2026
 * Supabase: Auth (Google) + tabelas + Storage.
 * Suporta votação geral e votação por academia.
 */
(function () {
  'use strict';

  const POLL_GERAL = 'melhores-2026';
  const BUCKET = 'candidatos-fotos';
  const config = window.TREINO_SECRETO_SUPABASE || {};

  const state = {
    client: null,
    user: null,
    scope: 'geral', // 'geral' | 'academia'
    academias: [],
    selectedAcademiaId: null,
    academySearch: '',
    candidatos: [],
    counts: {},      // votos da enquete atual (candidato_id -> total)
    countsGeral: {}, // votos de 'melhores-2026'
    rankingCounts: {}, // votos da academia selecionada nos resultados
    rankingAcademiaId: null,
    myVote: null,    // { voto_id, candidato_id, created_at } | null
    voteConfirmation: null, // { nome, antes, depois, candidatoId, poll }
    loading: false,
    dataSeq: 0,      // evita respostas antigas sobrescreverem a votação atual
    rankingSeq: 0
  };

  const dom = {
    userLabel: document.getElementById('user-label'),
    btnAuth: document.getElementById('btn-auth'),
    btnBrandHome: document.getElementById('btn-brand-home'),
    btnOpenMelhores: document.getElementById('btn-open-melhores'),
    btnOpenResultadosTop: document.getElementById('btn-open-resultados-top'),
    btnOpenResultados: document.getElementById('btn-open-resultados'),
    btnBackHome: document.getElementById('btn-back-home'),
    btnOpenCandidatos: document.getElementById('btn-open-candidatos'),
    btnOpenVotar: document.getElementById('btn-open-votar'),
    btnBackHub1: document.getElementById('btn-back-hub-1'),
    btnBackHub2: document.getElementById('btn-back-hub-2'),
    btnRefreshCandidatos: document.getElementById('btn-refresh-candidatos'),
    btnRefreshVotos: document.getElementById('btn-refresh-votos'),

    screens: {
      home: document.getElementById('screen-home'),
      hub: document.getElementById('screen-hub'),
      candidatos: document.getElementById('screen-candidatos'),
      votar: document.getElementById('screen-votar'),
      resultados: document.getElementById('screen-resultados')
    },

    // scope / academia
    btnScopeGeral: document.getElementById('btn-scope-geral'),
    btnScopeAcademia: document.getElementById('btn-scope-academia'),
    academyPanel: document.getElementById('academy-panel'),
    academySearch: document.getElementById('academy-search'),
    academyList: document.getElementById('academy-list'),
    academySelectedHint: document.getElementById('academy-selected-hint'),
    academiasCount: document.getElementById('academias-count'),
    hubContextText: document.getElementById('hub-context-text'),
    hubCandidatosDesc: document.getElementById('hub-candidatos-desc'),
    hubVotarDesc: document.getElementById('hub-votar-desc'),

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

    // candidatos
    candidatosList: document.getElementById('candidatos-list'),
    candidatosCount: document.getElementById('candidatos-count'),
    candidatosContextText: document.getElementById('candidatos-context-text'),
    candidatosScreenDesc: document.getElementById('candidatos-screen-desc'),
    btnChangeScopeCandidatos: document.getElementById('btn-change-scope-candidatos'),
    formCandidato: document.getElementById('form-candidato'),
    candNome: document.getElementById('cand-nome'),
    candApelido: document.getElementById('cand-apelido'),
    candModalidade: document.getElementById('cand-modalidade'),
    candAcademia: document.getElementById('cand-academia'),
    fieldCandAcademia: document.getElementById('field-cand-academia'),
    candAcademiaLock: document.getElementById('cand-academia-lock'),
    candFormHint: document.getElementById('cand-form-hint'),
    candFoto: document.getElementById('cand-foto'),
    fotoPreviewWrap: document.getElementById('foto-preview-wrap'),
    fotoPreview: document.getElementById('foto-preview'),
    btnRemoveFoto: document.getElementById('btn-remove-foto'),
    candFeedback: document.getElementById('cand-feedback'),
    btnSalvarCandidato: document.getElementById('btn-salvar-candidato'),

    // votar
    voteStatus: document.getElementById('vote-status'),
    votarList: document.getElementById('votar-list'),
    votarContextText: document.getElementById('votar-context-text'),
    votarScreenDesc: document.getElementById('votar-screen-desc'),
    btnChangeScopeVotar: document.getElementById('btn-change-scope-votar'),

    // resultados
    btnBackHub3: document.getElementById('btn-back-hub-3'),
    btnRefreshResultados: document.getElementById('btn-refresh-resultados'),
    resultadosStatus: document.getElementById('resultados-status'),
    rankingGeral: document.getElementById('ranking-geral'),
    rankingGeralCount: document.getElementById('ranking-geral-count'),
    rankingAcademia: document.getElementById('ranking-academia'),
    rankingAcademiaSelect: document.getElementById('ranking-academia-select')
  };

  // ------------------------------------
  // Utilitários
  // ------------------------------------
  function showScreen(name) {
    Object.keys(dom.screens).forEach(function (key) {
      dom.screens[key].hidden = key !== name;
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

  function setVoteStatus(message, type) {
    dom.voteStatus.textContent = message || '';
    dom.voteStatus.className = 'vote-status' + (type ? ' ' + type : '');
    dom.voteStatus.hidden = !message;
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

  function getSelectedAcademia() {
    if (!state.selectedAcademiaId) return null;
    return state.academias.find(function (a) { return a.id === state.selectedAcademiaId; }) || null;
  }

  function pollAcademia(id) {
    return 'academia-' + id;
  }

  function getCurrentPoll() {
    if (isAcademiaScope() && state.selectedAcademiaId) return pollAcademia(state.selectedAcademiaId);
    return POLL_GERAL;
  }

  function getScopeLabel() {
    if (isAcademiaScope()) {
      const acad = getSelectedAcademia();
      return acad ? ('Votação por Academia: ' + acad.nome) : 'Votação por Academia (selecione uma academia)';
    }
    return 'Votação Geral (todos os atletas)';
  }

  function getVisibleCandidatos() {
    if (!isAcademiaScope()) return state.candidatos.slice();
    if (!state.selectedAcademiaId) return [];
    return state.candidatos.filter(function (c) { return c.academia_id === state.selectedAcademiaId; });
  }

  function syncRankingAcademiaSelection() {
    if (!state.academias.length) {
      state.rankingAcademiaId = null;
      return;
    }
    if (!state.rankingAcademiaId || !state.academias.some(function (a) { return a.id === state.rankingAcademiaId; })) {
      state.rankingAcademiaId = state.academias[0].id;
    }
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
      // redireciona para o Google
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
    // Se a academia selecionada sumiu, limpa seleção
    if (state.selectedAcademiaId && !state.academias.some(function (a) { return a.id === state.selectedAcademiaId; })) {
      state.selectedAcademiaId = null;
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

  async function loadRankingCounts() {
    if (!state.client) {
      state.countsGeral = {};
      state.rankingCounts = {};
      return;
    }
    const [geral, academia] = await Promise.all([
      fetchCounts(POLL_GERAL),
      state.rankingAcademiaId ? fetchCounts(pollAcademia(state.rankingAcademiaId)) : Promise.resolve({})
    ]);
    state.countsGeral = geral;
    state.rankingCounts = academia;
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
    if (!state.client || state.loading) return;
    const seq = ++state.dataSeq;
    state.loading = true;
    try {
      await Promise.all([loadAcademias(), loadCandidatos(), loadCounts(), loadMyVote()]);
      if (seq !== state.dataSeq) return;
      renderAll();
    } catch (err) {
      if (seq !== state.dataSeq) return;
      console.error('[treino-secreto] refreshAll', err);
      dom.candidatosList.innerHTML = '<p class="empty">Erro ao carregar: ' + escapeHtml(friendlyError(err)) + '</p>';
      dom.votarList.innerHTML = '<p class="empty">Erro ao carregar: ' + escapeHtml(friendlyError(err)) + '</p>';
      setVoteStatus('Não foi possível carregar a votação. ' + escapeHtml(friendlyError(err)), 'warn');
    } finally {
      if (seq === state.dataSeq) state.loading = false;
    }
  }

  async function refreshVoteData() {
    if (!state.client || state.loading) return;
    const seq = ++state.dataSeq;
    state.loading = true;
    try {
      await Promise.all([loadCounts(), loadMyVote()]);
      if (seq !== state.dataSeq) return;
      renderCandidatos();
      renderVotar();
      updateScopeUI();
    } catch (err) {
      if (seq !== state.dataSeq) return;
      console.error('[treino-secreto] refreshVoteData', err);
      setVoteStatus('Não foi possível carregar a votação. ' + escapeHtml(friendlyError(err)), 'warn');
    } finally {
      if (seq === state.dataSeq) state.loading = false;
    }
  }

  async function refreshResultados() {
    if (!state.client) {
      renderResultados();
      return;
    }
    const seq = ++state.rankingSeq;
    try {
      await Promise.all([loadAcademias(), loadCandidatos(), loadRankingCounts()]);
      if (seq !== state.rankingSeq) return;
      syncRankingAcademiaSelection();
      renderResultados();
    } catch (err) {
      if (seq !== state.rankingSeq) return;
      console.error('[treino-secreto] refreshResultados', err);
      dom.resultadosStatus.textContent = 'Não foi possível carregar os resultados. ' + friendlyError(err);
      dom.resultadosStatus.className = 'vote-status warn';
      dom.resultadosStatus.hidden = false;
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

  function renderAcademias() {
    const list = state.academias.slice();
    dom.academiasCount.textContent = String(list.length);

    const q = normalizeText(state.academySearch).toLowerCase();
    const filtered = !q ? list : list.filter(function (a) {
      const hay = (String(a.nome || '') + ' ' + String(a.cidade || '') + ' ' + String(a.estado || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (!filtered.length) {
      const msg = list.length ? 'Nenhuma academia encontrada para essa busca.' : 'Nenhuma academia cadastrada ainda. Cadastre a primeira!';
      dom.academyList.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
    } else {
      dom.academyList.innerHTML = filtered.map(function (a) {
        const selected = state.selectedAcademiaId === a.id;
        const meta = academyMetaText(a);
        const initial = (a.nome || '?').trim().charAt(0).toUpperCase() || '?';
        const logo = a.foto_url
          ? '<img class="academy-item-logo" src="' + escapeHtml(a.foto_url) + '" alt="Logo de ' + escapeHtml(a.nome) + '" loading="lazy">'
          : '<div class="academy-item-logo-placeholder" aria-hidden="true">' + escapeHtml(initial) + '</div>';
        return '<button type="button" class="academy-item' + (selected ? ' is-selected' : '') + '" data-academia-id="' + escapeHtml(a.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
          logo +
          '<div class="academy-item-body">' +
            '<p class="academy-item-name">' + escapeHtml(a.nome) + '</p>' +
            (meta ? '<p class="academy-item-meta">' + escapeHtml(meta) + '</p>' : '') +
          '</div>' +
          (selected ? '<span class="academy-item-check">Selecionada</span>' : '') +
        '</button>';
      }).join('');
    }

    const selected = getSelectedAcademia();
    if (selected) {
      const meta = academyMetaText(selected);
      dom.academySelectedHint.innerHTML = 'Academia selecionada: <strong>' + escapeHtml(selected.nome) + '</strong>' + (meta ? ' <span class="muted">(' + escapeHtml(meta) + ')</span>' : '');
    } else if (isAcademiaScope()) {
      dom.academySelectedHint.textContent = 'Selecione uma academia para ver os candidatos e votar.';
    } else {
      dom.academySelectedHint.textContent = '';
    }
  }

  function updateScopeUI() {
    const geral = !isAcademiaScope();
    dom.btnScopeGeral.classList.toggle('is-active', geral);
    dom.btnScopeAcademia.classList.toggle('is-active', !geral);
    dom.btnScopeGeral.setAttribute('aria-selected', geral ? 'true' : 'false');
    dom.btnScopeAcademia.setAttribute('aria-selected', !geral ? 'true' : 'false');
    dom.academyPanel.hidden = geral;

    const label = getScopeLabel();
    dom.hubContextText.textContent = label;
    dom.candidatosContextText.textContent = label;
    dom.votarContextText.textContent = label;

    if (isAcademiaScope()) {
      const acad = getSelectedAcademia();
      dom.hubCandidatosDesc.textContent = acad
        ? 'Veja e cadastre candidatos da academia ' + acad.nome + '.'
        : 'Selecione uma academia para ver e cadastrar seus candidatos.';
      dom.hubVotarDesc.textContent = acad
        ? 'Vote no melhor atleta da academia ' + acad.nome + ' (1 voto por conta).'
        : 'Selecione uma academia para votar nos atletas dela.';
      dom.candidatosScreenDesc.textContent = acad
        ? 'Candidatos da academia ' + acad.nome + '.'
        : 'Selecione uma academia no hub para ver os candidatos.';
      dom.votarScreenDesc.innerHTML = acad
        ? 'Escolha um candidato da academia <strong>' + escapeHtml(acad.nome) + '</strong>. <strong>1 voto por conta Google.</strong>'
        : 'Selecione uma academia no hub para votar.';

      // Form de candidato: vinculado à academia selecionada
      if (acad) {
        dom.fieldCandAcademia.hidden = true;
        dom.candAcademia.value = acad.nome;
        dom.candAcademiaLock.hidden = false;
        dom.candAcademiaLock.innerHTML = 'Este candidato será vinculado à academia: <strong>' + escapeHtml(acad.nome) + '</strong>';
        dom.candFormHint.textContent = 'Entre com sua conta Google para cadastrar. O candidato será vinculado à academia selecionada.';
        dom.btnSalvarCandidato.disabled = false;
      } else {
        dom.fieldCandAcademia.hidden = true;
        dom.candAcademia.value = '';
        dom.candAcademiaLock.hidden = false;
        dom.candAcademiaLock.innerHTML = 'Selecione uma academia no hub para cadastrar candidatos nesta categoria.';
        dom.candFormHint.textContent = 'Selecione uma academia no hub antes de cadastrar um candidato nesta categoria.';
        dom.btnSalvarCandidato.disabled = true;
      }
    } else {
      dom.hubCandidatosDesc.textContent = 'Veja a lista e cadastre novos candidatos.';
      dom.hubVotarDesc.textContent = 'Escolha seu favorito (1 voto por conta Google).';
      dom.candidatosScreenDesc.textContent = 'Lista de candidatos cadastrados pela comunidade.';
      dom.votarScreenDesc.innerHTML = 'Escolha um candidato. <strong>1 voto por conta Google.</strong>';
      dom.fieldCandAcademia.hidden = false;
      dom.candAcademiaLock.hidden = true;
      dom.candAcademiaLock.textContent = '';
      dom.candFormHint.textContent = 'Entre com sua conta Google para cadastrar. O apelido é obrigatório.';
      dom.btnSalvarCandidato.disabled = false;
    }
  }

  function renderCandidatos() {
    const list = getVisibleCandidatos();
    dom.candidatosCount.textContent = String(list.length);
    if (!list.length) {
      const msg = isAcademiaScope()
        ? (state.selectedAcademiaId
            ? 'Nenhum candidato cadastrado nesta academia ainda. Seja o primeiro!'
            : 'Selecione uma academia para ver seus candidatos.')
        : 'Nenhum candidato cadastrado ainda. Seja o primeiro!';
      dom.candidatosList.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
      return;
    }
    dom.candidatosList.innerHTML = list.map(function (c) {
      const votos = Number(state.counts[c.id]) || 0;
      const nomeLine = c.nome ? '<p class="cand-nome">' + escapeHtml(c.nome) + '</p>' : '';
      return '<article class="candidato-card">' +
        candidatePhotoHtml(c, 'cand-foto') +
        '<div class="cand-body">' +
          '<p class="cand-apelido">' + escapeHtml(c.apelido) + '</p>' +
          nomeLine +
          candidateMetaHtml(c) +
        '</div>' +
        '<div class="cand-votos">' +
          '<p class="cand-votos-num">' + votos + '</p>' +
          '<p class="cand-votos-label">' + (votos === 1 ? 'voto' : 'votos') + '</p>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderVotar() {
    const list = getVisibleCandidatos().slice().sort(function (a, b) {
      const va = Number(state.counts[a.id]) || 0;
      const vb = Number(state.counts[b.id]) || 0;
      if (vb !== va) return vb - va;
      return String(a.apelido || '').localeCompare(String(b.apelido || ''), 'pt-BR');
    });

    if (!state.client) {
      setVoteStatus('Configure o Supabase em supabase-config.js para carregar candidatos e votar.', 'warn');
    } else if (isAcademiaScope() && !state.selectedAcademiaId) {
      setVoteStatus('Selecione uma academia no hub para votar na votação dela.', 'warn');
    } else if (!state.user) {
      setVoteStatus('Entre com sua conta Google para votar. É permitido apenas 1 voto por conta nesta votação.', 'warn');
    } else if (state.myVote) {
      const voted = list.find(function (c) { return c.id === state.myVote.candidato_id; });
      const nome = voted ? voted.apelido : 'seu candidato';
      const quando = fmtDate(state.myVote.created_at);
      const conf = state.voteConfirmation;
      if (conf && conf.poll === getCurrentPoll() && conf.candidatoId === state.myVote.candidato_id) {
        setVoteStatus('Voto confirmado! ' + conf.nome + ' passou de ' + conf.antes + ' para ' + conf.depois + ' votos.' + (quando ? ' Registrado em ' + quando + '.' : ''), 'voted');
      } else {
        setVoteStatus('Você já votou em "' + nome + '"' + (quando ? ' (' + quando + ')' : '') + '. Cada conta Google pode votar apenas uma vez nesta votação.', 'voted');
      }
    } else {
      setVoteStatus('Você ainda não votou nesta votação. Os números abaixo são os votos atuais; escolha seu candidato — o voto é único por conta Google.', '');
    }

    if (!list.length) {
      const msg = isAcademiaScope()
        ? (state.selectedAcademiaId
            ? 'Nenhum candidato cadastrado nesta academia ainda. Cadastre um na aba "Candidatos".'
            : 'Selecione uma academia no hub para ver os candidatos.')
        : 'Nenhum candidato cadastrado ainda. Cadastre um candidato na aba "Candidatos".';
      dom.votarList.innerHTML = '<p class="empty">' + escapeHtml(msg) + '</p>';
      return;
    }

    const total = totalVotesAll();
    dom.votarList.innerHTML = list.map(function (c, index) {
      const votos = Number(state.counts[c.id]) || 0;
      const pct = total > 0 ? Math.round((votos / total) * 100) : 0;
      const isMine = !!(state.myVote && state.myVote.candidato_id === c.id);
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
          '<p class="muted small" style="margin-top:8px;">' + pct + '% dos votos</p>' +
        '</div>' +
        '<div class="vote-action">' +
          '<div class="cand-votos">' +
            '<p class="cand-votos-num">' + votos + '</p>' +
            '<p class="cand-votos-label">votos atuais</p>' +
          '</div>' +
          actionHtml +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderAll() {
    renderAcademias();
    updateScopeUI();
    renderCandidatos();
    renderVotar();
  }

  function setResultadosStatus(message, type) {
    dom.resultadosStatus.textContent = message || '';
    dom.resultadosStatus.className = 'vote-status' + (type ? ' ' + type : '');
    dom.resultadosStatus.hidden = !message;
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
    const list = candidatos.slice().sort(function (a, b) {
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

  function renderResultados() {
    if (!state.client) {
      setResultadosStatus('Configure o Supabase em supabase-config.js para carregar os resultados.', 'warn');
      dom.rankingGeralCount.textContent = '0';
      dom.rankingGeral.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      dom.rankingAcademiaSelect.innerHTML = '';
      dom.rankingAcademia.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      return;
    }

    syncRankingAcademiaSelection();
    const totalGeral = Object.keys(state.countsGeral).reduce(function (sum, k) {
      return sum + (Number(state.countsGeral[k]) || 0);
    }, 0);
    setResultadosStatus('Ranking geral: ' + totalGeral + (totalGeral === 1 ? ' voto computado' : ' votos computados') + '.', '');

    dom.rankingGeralCount.textContent = String(state.candidatos.length);
    renderRankingBlock(dom.rankingGeral, state.candidatos, state.countsGeral, 'Nenhum candidato cadastrado ainda.');

    dom.rankingAcademiaSelect.innerHTML = state.academias.map(function (a) {
      const meta = academyMetaText(a);
      return '<option value="' + escapeHtml(a.id) + '">' + escapeHtml(a.nome) + (meta ? ' (' + escapeHtml(meta) + ')' : '') + '</option>';
    }).join('');

    if (!state.academias.length) {
      dom.rankingAcademiaSelect.innerHTML = '<option value="">Nenhuma academia cadastrada</option>';
      dom.rankingAcademia.innerHTML = '<p class="empty">Nenhuma academia cadastrada ainda. Cadastre uma no hub para ver o ranking por academia.</p>';
      return;
    }

    dom.rankingAcademiaSelect.value = state.rankingAcademiaId;
    const acad = state.academias.find(function (a) { return a.id === state.rankingAcademiaId; }) || state.academias[0];
    const atletas = state.candidatos.filter(function (c) { return c.academia_id === acad.id; });
    renderRankingBlock(dom.rankingAcademia, atletas, state.rankingCounts, 'Nenhum atleta cadastrado nesta academia ainda.');
  }

  // ------------------------------------
  // Ações: academia
  // ------------------------------------
  function selectAcademia(id) {
    if (state.selectedAcademiaId === id) return;
    state.selectedAcademiaId = id;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    renderAcademias();
    updateScopeUI();
    renderCandidatos();
    renderVotar();
    refreshVoteData();
  }

  function setScope(scope) {
    if (state.scope === scope) return;
    state.scope = scope;
    state.counts = {};
    state.myVote = null;
    state.voteConfirmation = null;
    renderAcademias();
    updateScopeUI();
    renderCandidatos();
    renderVotar();
    refreshVoteData();
  }

  function openResultados() {
    showScreen('resultados');
    renderResultados();
    refreshResultados();
  }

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
      setFeedback(dom.acadFeedback, 'Academia cadastrada com sucesso! Selecione-a na lista.', 'success');
      await loadAcademias();
      renderAcademias();
      updateScopeUI();
    } catch (err) {
      console.error('[treino-secreto] salvar academia', err);
      setFeedback(dom.acadFeedback, 'Não foi possível cadastrar: ' + friendlyError(err), 'error');
    } finally {
      dom.btnSalvarAcademia.disabled = false;
      dom.btnSalvarAcademia.textContent = 'Cadastrar academia';
    }
  }

  // ------------------------------------
  // Ações: candidato / voto
  // ------------------------------------
  async function handleSaveCandidato(event) {
    event.preventDefault();
    setFeedback(dom.candFeedback, '');

    if (!state.client) {
      setFeedback(dom.candFeedback, 'Configure o Supabase em supabase-config.js antes de cadastrar.', 'error');
      return;
    }
    if (!state.user) {
      setFeedback(dom.candFeedback, 'Entre com sua conta Google para cadastrar um candidato.', 'error');
      await ensureLoggedIn();
      return;
    }
    if (isAcademiaScope() && !state.selectedAcademiaId) {
      setFeedback(dom.candFeedback, 'Selecione uma academia no hub antes de cadastrar.', 'error');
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
      setFeedback(dom.candFeedback, 'Candidato cadastrado com sucesso!', 'success');
      await refreshAll();
      updateScopeUI();
    } catch (err) {
      console.error('[treino-secreto] salvar candidato', err);
      setFeedback(dom.candFeedback, 'Não foi possível cadastrar: ' + friendlyError(err), 'error');
    } finally {
      updateScopeUI();
      dom.btnSalvarCandidato.disabled = false;
      dom.btnSalvarCandidato.textContent = 'Cadastrar candidato';
    }
  }

  async function handleVote(candidatoId) {
    if (!state.client) {
      alert('Configure o Supabase em supabase-config.js para votar.');
      return;
    }
    if (!state.user) {
      await ensureLoggedIn();
      return;
    }
    if (isAcademiaScope() && !state.selectedAcademiaId) {
      setVoteStatus('Selecione uma academia no hub para votar.', 'warn');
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
      const depois = Number(state.counts[candidatoId]) || 0;
      state.voteConfirmation = {
        nome: nome,
        antes: antes,
        depois: depois,
        candidatoId: candidatoId,
        poll: poll
      };
      renderCandidatos();
      renderVotar();
      setVoteStatus('Voto confirmado! ' + nome + ' passou de ' + antes + ' para ' + depois + ' votos.', 'voted');
    } catch (err) {
      console.error('[treino-secreto] votar', err);
      if (isUniqueViolation(err)) {
        state.voteConfirmation = null;
        await loadMyVote();
        renderVotar();
        setVoteStatus('Voto duplicado bloqueado: você já votou nesta votação. Cada conta Google pode votar apenas uma vez.', 'voted');
      } else {
        alert('Não foi possível registrar seu voto: ' + friendlyError(err));
        await refreshAll();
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
    dom.btnBrandHome.addEventListener('click', function () { showScreen('home'); });
    dom.btnOpenMelhores.addEventListener('click', function () { showScreen('hub'); });
    dom.btnBackHome.addEventListener('click', function () { showScreen('home'); });
    dom.btnOpenResultadosTop.addEventListener('click', openResultados);
    dom.btnOpenResultados.addEventListener('click', openResultados);

    dom.btnScopeGeral.addEventListener('click', function () { setScope('geral'); });
    dom.btnScopeAcademia.addEventListener('click', function () { setScope('academia'); });

    dom.academySearch.addEventListener('input', function () {
      state.academySearch = dom.academySearch.value;
      renderAcademias();
    });
    dom.academyList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-academia-id]');
      if (!btn) return;
      selectAcademia(btn.getAttribute('data-academia-id'));
    });

    dom.formAcademia.addEventListener('submit', handleSaveAcademia);
    dom.acadFoto.addEventListener('change', handleAcadFotoChange);
    dom.btnRemoveAcadFoto.addEventListener('click', clearAcadFotoPreview);

    dom.btnOpenCandidatos.addEventListener('click', function () { showScreen('candidatos'); renderCandidatos(); });
    dom.btnOpenVotar.addEventListener('click', function () { showScreen('votar'); renderVotar(); refreshVoteData(); });
    dom.btnBackHub1.addEventListener('click', function () { showScreen('hub'); renderAcademias(); updateScopeUI(); });
    dom.btnBackHub2.addEventListener('click', function () { showScreen('hub'); renderAcademias(); updateScopeUI(); });
    dom.btnBackHub3.addEventListener('click', function () { showScreen('hub'); renderAcademias(); updateScopeUI(); });
    dom.btnChangeScopeCandidatos.addEventListener('click', function () { showScreen('hub'); });
    dom.btnChangeScopeVotar.addEventListener('click', function () { showScreen('hub'); });

    dom.btnAuth.addEventListener('click', function () {
      if (dom.btnAuth.dataset.action === 'logout') signOut();
      else signInWithGoogle();
    });

    dom.btnRefreshCandidatos.addEventListener('click', refreshAll);
    dom.btnRefreshVotos.addEventListener('click', refreshVoteData);
    dom.btnRefreshResultados.addEventListener('click', refreshResultados);
    dom.rankingAcademiaSelect.addEventListener('change', function () {
      state.rankingAcademiaId = dom.rankingAcademiaSelect.value || null;
      state.rankingCounts = {};
      renderResultados();
      refreshResultados();
    });
    dom.formCandidato.addEventListener('submit', handleSaveCandidato);
    dom.candFoto.addEventListener('change', handleFotoChange);
    dom.btnRemoveFoto.addEventListener('click', clearFotoPreview);

    dom.votarList.addEventListener('click', function (event) {
      const btn = event.target.closest('[data-vote-id]');
      if (!btn) return;
      handleVote(btn.getAttribute('data-vote-id'));
    });
  }

  // ------------------------------------
  // Init
  // ------------------------------------
  async function init() {
    bindEvents();
    showScreen('home');
    setVoteStatus('Carregando...', '');
    updateScopeUI();

    state.client = createClient();
    if (!state.client) {
      setUser(null);
      dom.candidatosList.innerHTML = '<p class="empty">Configure o Supabase em <code>supabase-config.js</code> para ativar cadastro e votação.</p>';
      setVoteStatus('Configure o Supabase em supabase-config.js para carregar candidatos e votar.', 'warn');
      dom.votarList.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      dom.academyList.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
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
