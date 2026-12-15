/**
 * Treino Secreto - Melhores do Ano 2026
 * Supabase: Auth (Google) + tabelas + Storage.
 */
(function () {
  'use strict';

  const POLL = 'melhores-2026';
  const BUCKET = 'candidatos-fotos';
  const config = window.TREINO_SECRETO_SUPABASE || {};

  const state = {
    client: null,
    user: null,
    candidatos: [],
    counts: {},      // candidato_id -> total
    myVote: null,    // { voto_id, candidato_id, created_at } | null
    loading: false
  };

  const dom = {
    userLabel: document.getElementById('user-label'),
    btnAuth: document.getElementById('btn-auth'),
    btnBrandHome: document.getElementById('btn-brand-home'),
    btnOpenMelhores: document.getElementById('btn-open-melhores'),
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
      votar: document.getElementById('screen-votar')
    },

    candidatosList: document.getElementById('candidatos-list'),
    candidatosCount: document.getElementById('candidatos-count'),
    formCandidato: document.getElementById('form-candidato'),
    candNome: document.getElementById('cand-nome'),
    candApelido: document.getElementById('cand-apelido'),
    candModalidade: document.getElementById('cand-modalidade'),
    candAcademia: document.getElementById('cand-academia'),
    candFoto: document.getElementById('cand-foto'),
    fotoPreviewWrap: document.getElementById('foto-preview-wrap'),
    fotoPreview: document.getElementById('foto-preview'),
    btnRemoveFoto: document.getElementById('btn-remove-foto'),
    candFeedback: document.getElementById('cand-feedback'),
    btnSalvarCandidato: document.getElementById('btn-salvar-candidato'),

    voteStatus: document.getElementById('vote-status'),
    votarList: document.getElementById('votar-list')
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
  async function loadCandidatos() {
    if (!state.client) {
      state.candidatos = [];
      return;
    }
    const { data, error } = await state.client
      .from('ts_candidatos')
      .select('id, created_at, nome, apelido, modalidade, academia, foto_url')
      .order('apelido', { ascending: true });
    if (error) throw error;
    state.candidatos = Array.isArray(data) ? data : [];
  }

  async function loadCounts() {
    if (!state.client) {
      state.counts = {};
      return;
    }
    const { data, error } = await state.client.rpc('ts_contagem_votos', { p_enquete: POLL });
    if (error) throw error;
    const map = {};
    (Array.isArray(data) ? data : []).forEach(function (row) {
      map[row.candidato_id] = Number(row.total_votos) || 0;
    });
    state.counts = map;
  }

  async function loadMyVote() {
    state.myVote = null;
    if (!state.client || !state.user) return;
    const { data, error } = await state.client.rpc('ts_meu_voto', { p_enquete: POLL });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    state.myVote = row && row.candidato_id ? row : null;
  }

  async function refreshAll() {
    if (!state.client || state.loading) return;
    state.loading = true;
    try {
      await Promise.all([loadCandidatos(), loadCounts(), loadMyVote()]);
      renderCandidatos();
      renderVotar();
    } catch (err) {
      console.error('[treino-secreto] refreshAll', err);
      dom.candidatosList.innerHTML = '<p class="empty">Erro ao carregar: ' + escapeHtml(friendlyError(err)) + '</p>';
      dom.votarList.innerHTML = '<p class="empty">Erro ao carregar: ' + escapeHtml(friendlyError(err)) + '</p>';
      setVoteStatus('Não foi possível carregar a votação. Verifique a configuração do Supabase.', 'warn');
    } finally {
      state.loading = false;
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

  function renderCandidatos() {
    const list = state.candidatos;
    dom.candidatosCount.textContent = String(list.length);
    if (!list.length) {
      dom.candidatosList.innerHTML = '<p class="empty">Nenhum candidato cadastrado ainda. Seja o primeiro!</p>';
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
    const list = state.candidatos.slice().sort(function (a, b) {
      const va = Number(state.counts[a.id]) || 0;
      const vb = Number(state.counts[b.id]) || 0;
      if (vb !== va) return vb - va;
      return String(a.apelido || '').localeCompare(String(b.apelido || ''), 'pt-BR');
    });

    if (!state.client) {
      setVoteStatus('Configure o Supabase em supabase-config.js para carregar candidatos e votar.', 'warn');
    } else if (!state.user) {
      setVoteStatus('Entre com sua conta Google para votar. É permitido apenas 1 voto por conta.', 'warn');
    } else if (state.myVote) {
      const voted = state.candidatos.find(function (c) { return c.id === state.myVote.candidato_id; });
      const nome = voted ? voted.apelido : 'seu candidato';
      const quando = fmtDate(state.myVote.created_at);
      setVoteStatus('Você já votou em "' + nome + '"' + (quando ? ' (' + quando + ')' : '') + '. Cada conta Google pode votar apenas uma vez.', 'voted');
    } else {
      setVoteStatus('Você ainda não votou. Escolha seu candidato — o voto é único por conta Google.', '');
    }

    if (!list.length) {
      dom.votarList.innerHTML = '<p class="empty">Nenhum candidato cadastrado ainda. Cadastre um candidato na aba "Candidatos".</p>';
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
            '<p class="cand-votos-label">' + (votos === 1 ? 'voto' : 'votos') + '</p>' +
          '</div>' +
          actionHtml +
        '</div>' +
      '</article>';
    }).join('');
  }

  // ------------------------------------
  // Ações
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

    const nome = normalizeText(dom.candNome.value);
    const apelido = normalizeText(dom.candApelido.value);
    const modalidade = normalizeText(dom.candModalidade.value);
    const academia = normalizeText(dom.candAcademia.value);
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

      const payload = {
        user_id: state.user.id,
        nome: nome || null,
        apelido: apelido,
        modalidade: modalidade || null,
        academia: academia || null,
        foto_url: fotoUrl
      };

      const { error } = await state.client.from('ts_candidatos').insert(payload);
      if (error) throw error;

      dom.formCandidato.reset();
      clearFotoPreview();
      setFeedback(dom.candFeedback, 'Candidato cadastrado com sucesso!', 'success');
      await refreshAll();
    } catch (err) {
      console.error('[treino-secreto] salvar candidato', err);
      setFeedback(dom.candFeedback, 'Não foi possível cadastrar: ' + friendlyError(err), 'error');
    } finally {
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
    if (state.myVote) {
      setVoteStatus('Você já votou. Cada conta Google pode votar apenas uma vez.', 'voted');
      renderVotar();
      return;
    }

    const candidato = state.candidatos.find(function (c) { return c.id === candidatoId; });
    const nome = candidato ? candidato.apelido : 'este candidato';
    const ok = confirm('Confirmar seu voto em "' + nome + '"?\n\nAtenção: só é permitido 1 voto por conta Google e não será possível trocar depois.');
    if (!ok) return;

    dom.votarList.querySelectorAll('[data-vote-id]').forEach(function (btn) { btn.disabled = true; });

    try {
      const { error } = await state.client.from('ts_votos').insert({
        user_id: state.user.id,
        candidato_id: candidatoId,
        enquete: POLL
      });
      if (error) throw error;

      await refreshAll();
      setVoteStatus('Voto registrado com sucesso! Obrigado por participar.', 'voted');
    } catch (err) {
      console.error('[treino-secreto] votar', err);
      if (isUniqueViolation(err)) {
        await loadMyVote();
        renderVotar();
        setVoteStatus('Você já votou nesta enquete. Cada conta Google pode votar apenas uma vez.', 'voted');
      } else {
        alert('Não foi possível registrar seu voto: ' + friendlyError(err));
        await refreshAll();
      }
    }
  }

  // ------------------------------------
  // Foto preview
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

  // ------------------------------------
  // Bindings
  // ------------------------------------
  function bindEvents() {
    dom.btnBrandHome.addEventListener('click', function () { showScreen('home'); });
    dom.btnOpenMelhores.addEventListener('click', function () { showScreen('hub'); });
    dom.btnBackHome.addEventListener('click', function () { showScreen('home'); });
    dom.btnOpenCandidatos.addEventListener('click', function () { showScreen('candidatos'); renderCandidatos(); });
    dom.btnOpenVotar.addEventListener('click', function () { showScreen('votar'); renderVotar(); refreshAll(); });
    dom.btnBackHub1.addEventListener('click', function () { showScreen('hub'); });
    dom.btnBackHub2.addEventListener('click', function () { showScreen('hub'); });

    dom.btnAuth.addEventListener('click', function () {
      if (dom.btnAuth.dataset.action === 'logout') signOut();
      else signInWithGoogle();
    });

    dom.btnRefreshCandidatos.addEventListener('click', refreshAll);
    dom.btnRefreshVotos.addEventListener('click', refreshAll);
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

    state.client = createClient();
    if (!state.client) {
      setUser(null);
      dom.candidatosList.innerHTML = '<p class="empty">Configure o Supabase em <code>supabase-config.js</code> para ativar cadastro e votação.</p>';
      setVoteStatus('Configure o Supabase em supabase-config.js para carregar candidatos e votar.', 'warn');
      dom.votarList.innerHTML = '<p class="empty">Aguardando configuração do Supabase.</p>';
      return;
    }

    state.client.auth.onAuthStateChange(function (_event, session) {
      const user = session && session.user ? session.user : null;
      const sameUser = state.user && user && state.user.id === user.id;
      setUser(user);
      if (!user) {
        state.myVote = null;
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
