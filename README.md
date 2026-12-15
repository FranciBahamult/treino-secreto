# Treino Secreto

Webapp de votação para esportes de luta.

## O que já tem
- Tela inicial com botão **"Melhores do ano 2026"**.
- Tela da premiação com duas opções:
  - **Candidatos**: lista de candidatos + cadastro.
  - **Votar**: votação com ranking/contagem.
- Cadastro de candidato:
  - **Nome** (opcional)
  - **Apelido** (obrigatório)
  - **Modalidade** (opcional)
  - **Academia** (opcional)
  - **Foto** (opcional, upload)
- Login com **Google** (Supabase Auth).
- **1 voto por conta Google** por enquete (garantido no banco com restrição `unique(user_id, enquete)` + aviso na tela quando o usuário já votou).

## Configuração (Supabase)

1. Crie um projeto no [Supabase](https://supabase.com).
2. No **SQL Editor**, execute o arquivo [`supabase-setup.sql`](./supabase-setup.sql).
3. Em **Authentication > Providers**, habilite **Google**.
4. Em **Authentication > URL Configuration**, configure:
   - **Site URL**: URL do seu app (ex.: `https://seu-dominio.surge.sh`)
   - **Redirect URLs**: inclua a URL do app (ex.: `https://seu-dominio.surge.sh/`)
5. Em [`supabase-config.js`](./supabase-config.js), preencha:
   - `url` (Project URL)
   - `anonKey` (chave publishable/anon)

> O script SQL também cria o bucket `candidatos-fotos` (público) e as policies de Storage. Se o bucket não for criado automaticamente pelo SQL no seu projeto, crie manualmente em **Storage** com o nome `candidatos-fotos` (Public bucket = ON) e rode o SQL novamente.

## Estrutura
- `index.html` — interface
- `style.css` — estilos
- `app.js` — lógica (auth Google, cadastro, votação)
- `supabase-config.js` — configuração do Supabase (preencher)
- `supabase-setup.sql` — tabelas, RLS, RPCs e Storage

## Observações
- A chave `anon` é pública por design. **Nunca** use `service_role` no front-end.
- O limite de 1 voto é garantido no banco (`ts_votos`), não só na interface.
- Fotos são salvas no Storage do Supabase no bucket `candidatos-fotos`.

## Prompt para configurar no Supabase (usar no Gemini)

Copie e cole o prompt abaixo no Gemini:

```text
Você é um especialista em Supabase e vai me orientar passo a passo, de forma simples, para configurar o Supabase de um webapp que eu já criei.

## Contexto do meu projeto
- Nome do app: "Treino Secreto" (webapp de esportes de luta).
- O app é front-end (HTML/CSS/JS) e usa Supabase no navegador com a chave publishable/anon.
- Arquivos do projeto: index.html, style.css, app.js, supabase-config.js, supabase-setup.sql.
- Eu vou colar o conteúdo do arquivo `supabase-setup.sql` abaixo quando você pedir (ou você pode me pedir para colar).

## O que o app faz
- Tela inicial com botão "Melhores do ano 2026".
- Tela com duas opções: "Candidatos" e "Votar".
- Cadastro de candidatos com campos: Nome (opcional), Apelido (obrigatório), Modalidade (opcional), Academia (opcional) e Foto (opcional, upload).
- Login com conta Google.
- Regra importante: cada usuário só pode votar 1 vez (garantido no banco por restrição única).

## O que eu preciso que você me instrua no Supabase (passo a passo)
1. Criar/configurar o projeto no Supabase (o que clicar).
2. Onde rodar o `supabase-setup.sql` (SQL Editor) e como confirmar que deu certo.
3. Como habilitar o login com Google (Authentication > Providers > Google): quais campos preencher e onde obter Client ID/Secret no Google Cloud.
4. Quais URLs configurar em Authentication > URL Configuration (Site URL e Redirect URLs). Meu app pode rodar em:
   - localmente (ex.: http://localhost:5500 ou http://127.0.0.1:5500)
   - e também em um domínio publicado (ex.: https://MEU-DOMINIO.surge.sh)
   Me diga exatamente quais URLs eu devo cadastrar.
5. Como pegar a Project URL e a chave anon/publishable e onde colocar no `supabase-config.js` (sem usar service_role).
6. Como confirmar que o bucket de Storage `candidatos-fotos` foi criado e está público, e o que fazer se não tiver sido criado.
7. Como testar se está tudo funcionando (criar candidato, enviar foto, votar, e tentar votar de novo para ver o bloqueio).
8. Se der erro, me ajude a diagnosticar (me diga quais prints/logs/erros eu devo te mandar).

## Restrições
- Não use a chave `service_role` no front-end.
- Me dê instruções claras, com o caminho dos menus do Supabase.
- Quando houver algo que depende do meu domínio/URL, me pergunte qual é a URL final do meu app.

Comece me perguntando: (a) se eu já criei o projeto no Supabase, (b) qual é a URL onde o app vai rodar (local e/ou domínio publicado), e (c) se eu já tenho um OAuth Client do Google ou preciso criar. Depois me guie passo a passo.
```
