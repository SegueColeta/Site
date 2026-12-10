import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { apiRequest } from './api.js';

const views = [
  ['overview', '◫', 'Visão geral'],
  ['routes', '⌁', 'Rotas'],
  ['drivers', '♧', 'Motoristas'],
  ['access', '⚿', 'Acessos'],
  ['requests', '▣', 'Coletas especiais'],
  ['notices', '◉', 'Avisos'],
  ['tracking', '⌖', 'Acompanhamento'],
];
const weekdays = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

function readStoredUser() {
  try { return JSON.parse(localStorage.getItem('segue_user') || 'null'); }
  catch { return null; }
}

function ActionButton({ children, onClick, kind = 'secondary', ...props }) {
  return <button className={kind} onClick={onClick} {...props}>{children}</button>;
}

function DataTable({ columns, children }) {
  if (!children || children.length === 0) return <div className="empty">Nenhum registro encontrado.</div>;
  return <div className="table-wrap"><table><thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

const defaultApiUrl = window.location.hostname.endsWith('.trycloudflare.com')
  ? window.location.origin
  : (import.meta.env.VITE_API_BASE_URL || 'https://api-indol-five-31.vercel.app');

export default function App() {
  const [apiUrl, setApiUrl] = useState(() => window.location.hostname.endsWith('.trycloudflare.com')
    ? window.location.origin
    : (localStorage.getItem('segue_api') || defaultApiUrl));
  const [token, setToken] = useState(() => localStorage.getItem('segue_token') || '');
  const [user, setUser] = useState(readStoredUser);
  const [view, setView] = useState('overview');
  const [data, setData] = useState({ users: [], routes: [], requests: [], notices: [] });
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const request = useCallback((path, method = 'GET', body, authToken = token, baseUrl = apiUrl) =>
    apiRequest(baseUrl, authToken, path, method, body), [apiUrl, token]);

  const loadData = useCallback(async () => {
    if (!token || !user || user.tipo !== 'adm') return;
    setLoading(true);
    setMessage('');
    try {
      const [users, routes, requests, notices] = await Promise.all([
        request('/users'), request('/routes'), request('/special-collections'), request('/notifications'),
      ]);
      setData({ users, routes, requests, notices });
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, [request, token, user]);

  const loadLocations = useCallback(async () => {
    if (!token || view !== 'tracking') return;
    try {
      const active = await request('/locations/active');
      const withTracks = await Promise.all(active.map(async (run) => ({
        ...run,
        history: await request(`/locations/history/${run.run_id}`),
      })));
      setLocations(withTracks);
    }
    catch (error) { setMessage(error.message); }
  }, [request, token, view]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => {
    if (view !== 'tracking' || !token) return undefined;
    loadLocations();
    const timer = window.setInterval(loadLocations, 5000);
    return () => window.clearInterval(timer);
  }, [loadLocations, token, view]);

  async function handleLogin(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const baseUrl = String(fields.get('api')).trim().replace(/\/$/, '');
    setLoginError('');
    try {
      const result = await apiRequest(baseUrl, null, '/auth/login', 'POST', {
        email: fields.get('email'), senha: fields.get('senha'),
      });
      if (result.usuario.tipo !== 'adm') throw new Error('Esta conta não tem perfil de administrador.');
      localStorage.setItem('segue_api', baseUrl);
      localStorage.setItem('segue_token', result.access_token);
      localStorage.setItem('segue_user', JSON.stringify(result.usuario));
      setApiUrl(baseUrl);
      setToken(result.access_token);
      setUser(result.usuario);
    } catch (error) {
      setLoginError(error.message);
    }
  }

  function logout() {
    localStorage.removeItem('segue_token');
    localStorage.removeItem('segue_user');
    setToken('');
    setUser(null);
    setProfileOpen(false);
    setData({ users: [], routes: [], requests: [], notices: [] });
    setLocations([]);
  }

  useEffect(() => {
    if (token && user && user.tipo !== 'adm') {
      logout();
      setLoginError('Esta conta não tem perfil de administrador.');
    }
  }, [token, user]);

  async function saveDialog(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = Object.fromEntries(form.entries());
    try {
      if (dialog.kind === 'user') {
        const values = {
          nome: fields.nome.trim(), email: fields.email.trim(), telefone: fields.telefone.trim(),
          caminhao: fields.caminhao.trim(), tipo: fields.tipo,
        };
        if (fields.senha) values.senha = fields.senha;
        if (dialog.item) {
          values.ativo = fields.ativo === 'true';
          await request(`/users/${dialog.item.id}`, 'PATCH', values);
        } else {
          values.senha = fields.senha;
          await request('/users', 'POST', values);
        }
      } else if (dialog.kind === 'route') {
        const values = {
          nome: fields.nome.trim(), bairro: fields.bairro.trim(),
          ruas: fields.ruas.split(',').map((street) => street.trim()).filter(Boolean),
          dias_semana: form.getAll('dias_semana').map(Number), horario: fields.horario,
          motorista_id: fields.motorista_id ? Number(fields.motorista_id) : null, ativo: true,
        };
        if (dialog.item) await request(`/routes/${dialog.item.id}`, 'PUT', values);
        else await request('/routes', 'POST', values);
      } else if (dialog.kind === 'request') {
        await request(`/special-collections/${dialog.item.id}`, 'PATCH', {
          status: fields.status, agendada_para: fields.agendada_para, resposta: fields.resposta.trim(),
        });
      } else if (dialog.kind === 'notice') {
        await request('/notifications', 'POST', { titulo: fields.titulo.trim(), mensagem: fields.mensagem.trim() });
      }
      setDialog(null);
      await loadData();
      if (view === 'tracking') await loadLocations();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function deleteItem(path, label) {
    if (!window.confirm(`Excluir ${label}?`)) return;
    try {
      await request(path, 'DELETE');
      await loadData();
    } catch (error) { setMessage(error.message); }
  }

  const pageTitle = useMemo(() => views.find(([id]) => id === view)?.[2] || 'Visão geral', [view]);

  if (!token || !user) {
    return <LoginScreen apiUrl={apiUrl} onSubmit={handleLogin} error={loginError} />;
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#inicio" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark small">♻</span><span>Segue Coleta<small>Administração</small></span>
        </a>
        <nav aria-label="Navegação principal">
          {views.map(([id, icon, title]) => (
            <button key={id} className={view === id ? 'active' : ''} onClick={() => setView(id)}>
              {icon}<span>{title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="logout" onClick={() => setProfileOpen(true)}>Meu perfil · {user.nome}</button>
        </div>
      </aside>

      <main className="content">
        <header>
          <div><p className="eyebrow">SEGUE COLETA / ADMIN</p><h1>{pageTitle}</h1></div>
          <button className="icon-button" title="Atualizar" onClick={() => { loadData(); if (view === 'tracking') loadLocations(); }}>↻</button>
        </header>
        {message && <div id="message" role="status">{message}</div>}
        {loading && <div className="loading">Atualizando dados…</div>}
        <section>
          {view === 'overview' && <Overview data={data} onNavigate={setView} onAnswer={(item) => setDialog({ kind: 'request', item })} />}
          {view === 'routes' && <RoutesPage routes={data.routes} users={data.users} onCreate={() => setDialog({ kind: 'route' })} onEdit={(item) => setDialog({ kind: 'route', item })} onDelete={(item) => deleteItem(`/routes/${item.id}`, 'esta rota')} />}
          {view === 'drivers' && <UsersPage users={data.users.filter((item) => item.tipo === 'motorista')} driverMode onCreate={() => setDialog({ kind: 'user', role: 'motorista' })} onEdit={(item) => setDialog({ kind: 'user', item })} onDelete={(item) => deleteItem(`/users/${item.id}`, 'este motorista')} />}
          {view === 'access' && <UsersPage users={data.users} onCreate={() => setDialog({ kind: 'user' })} onEdit={(item) => setDialog({ kind: 'user', item })} onDelete={(item) => deleteItem(`/users/${item.id}`, 'este acesso')} />}
          {view === 'requests' && <RequestsPage items={data.requests} onAnswer={(item) => setDialog({ kind: 'request', item })} />}
          {view === 'notices' && <NoticesPage items={data.notices} onCreate={() => setDialog({ kind: 'notice' })} />}
          {view === 'tracking' && <TrackingPage items={locations} onRefresh={loadLocations} />}
        </section>
      </main>

      {dialog && <EditorDialog dialog={dialog} users={data.users} onClose={() => setDialog(null)} onSubmit={saveDialog} />}
      {profileOpen && <ProfileDialog user={user} onClose={() => setProfileOpen(false)} onLogout={logout} />}
    </div>
  );
}

function LoginScreen({ apiUrl, onSubmit, error }) {
  return (
    <main className="login-wrap">
      <section className="login-card">
        <div className="brand-mark">♻</div><p className="eyebrow">GESTÃO MUNICIPAL</p>
        <h1>Segue Coleta</h1><p className="muted">Painel administrativo conectado à API do aplicativo.</p>
        <form onSubmit={onSubmit}>
          <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
          <label>Senha<input name="senha" type="password" autoComplete="current-password" required /></label>
          <label className="api-label">Endereço da API<input name="api" type="url" defaultValue={apiUrl} placeholder="http://127.0.0.1:8000" required /></label>
          <button className="primary">Entrar no painel</button>
          <p className="error" role="alert">{error}</p>
        </form>
      </section>
    </main>
  );
}

function Overview({ data, onNavigate, onAnswer }) {
  const openRequests = data.requests.filter((item) => !['concluida', 'cancelada'].includes(item.status)).length;
  const stats = [
    ['Rotas cadastradas', data.routes.length],
    ['Motoristas', data.users.filter((item) => item.tipo === 'motorista' && item.ativo).length],
    ['Solicitações abertas', openRequests],
    ['Avisos publicados', data.notices.length],
  ];
  return <>
    <div className="grid">{stats.map(([label, value]) => <article className="card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></article>)}</div>
    <div className="section-head"><h2>Solicitações recentes</h2><ActionButton onClick={() => onNavigate('requests')}>Ver solicitações</ActionButton></div>
    <RequestCards items={data.requests.slice(0, 4)} onAnswer={onAnswer} />
  </>;
}

function RoutesPage({ routes, users, onCreate, onEdit, onDelete }) {
  return <>
    <div className="section-head"><h2>Planejamento da coleta</h2><ActionButton kind="primary" onClick={onCreate}>+ Nova rota</ActionButton></div>
    <DataTable columns={['Rota', 'Bairro', 'Motorista', 'Dias', 'Horário', 'Ações']}>
      {routes.map((route) => <tr key={route.id}>
        <td><strong>{route.nome}</strong><br /><span className="muted">{(route.ruas || []).join(', ')}</span></td>
        <td>{route.bairro}</td><td>{users.find((item) => item.id === route.motorista_id)?.nome || 'Sem motorista'}</td>
        <td>{(route.dias_semana || []).map((day) => weekdays[day - 1]?.slice(0, 3)).join(', ') || '—'}</td><td>{route.horario || '—'}</td>
        <td><div className="row-actions"><button onClick={() => onEdit(route)}>Editar</button><button onClick={() => onDelete(route)}>Excluir</button></div></td>
      </tr>)}
    </DataTable>
  </>;
}

function UsersPage({ users, driverMode = false, onCreate, onEdit, onDelete }) {
  return <>
    <div className="section-head"><h2>{driverMode ? 'Equipe de coleta' : 'Contas e permissões'}</h2><ActionButton kind="primary" onClick={onCreate}>{driverMode ? '+ Cadastrar motorista' : '+ Novo acesso'}</ActionButton></div>
    <DataTable columns={['Nome', ...(driverMode ? ['E-mail / CPF', 'Veículo'] : ['Perfil', 'E-mail']), 'Situação', 'Ações']}>
      {users.map((item) => <tr key={item.id}>
        <td><strong>{item.nome}</strong></td>
        {driverMode ? <><td>{item.email}</td><td>{item.caminhao || '—'}</td></> : <><td>{item.tipo}</td><td>{item.email}</td></>}
        <td><span className={`badge ${item.ativo ? '' : 'off'}`}>{item.ativo ? 'Ativo' : 'Desativado'}</span></td>
        <td><div className="row-actions"><button onClick={() => onEdit(item)}>Editar</button><button onClick={() => onDelete(item)}>Excluir</button></div></td>
      </tr>)}
    </DataTable>
  </>;
}

function RequestCards({ items, onAnswer }) {
  if (!items.length) return <div className="panel empty">Nenhuma solicitação recebida.</div>;
  return <div className="map-list">{items.map((item) => <article className="panel" key={item.id}>
    <div className="section-head card-heading"><h2>{item.description || 'Coleta especial'}</h2><span className="badge">{item.status}</span></div>
    <p className="muted">{item.citizen_name} · {item.phone} · {item.address}</p><p>{item.response || 'Sem resposta registrada'}</p>
    {onAnswer && <ActionButton onClick={() => onAnswer(item)}>Atualizar solicitação</ActionButton>}
  </article>)}</div>;
}

function RequestsPage({ items, onAnswer }) {
  return <><div className="section-head"><h2>Atendimento ao cidadão</h2></div><RequestCards items={items} onAnswer={onAnswer} /></>;
}

function NoticesPage({ items, onCreate }) {
  return <>
    <div className="section-head"><h2>Comunicação</h2><ActionButton kind="primary" onClick={onCreate}>＋ Publicar aviso</ActionButton></div>
      <div className="panel">{items.length ? items.map((item) => <article className="notice" key={item.id}><strong>{item.title}</strong>{item.body}<p className="muted">{item.created_at}</p></article>) : <div className="empty">Nenhum aviso publicado.</div>}</div>
  </>;
}

function TrackingPage({ items, onRefresh }) {
  const lastPoint = items[0] ? [Number(items[0].latitude), Number(items[0].longitude)] : [-8.8828, -36.4967];
  return <>
    <div className="section-head"><div><h2>Coletas em andamento</h2><p className="muted live-caption">Posição GPS atualizada automaticamente a cada 5 segundos.</p></div><ActionButton onClick={onRefresh}>Atualizar agora</ActionButton></div>
    {items.length ? <>
      <div className="map-legend"><span className="live-dot" /> Posição atual do motorista <span className="green-line" /> Trajeto registrado pelo GPS</div>
      <div className="tracking-map-wrap">
        <MapContainer center={lastPoint} zoom={15} scrollWheelZoom className="tracking-map">
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <FollowLivePosition items={items} />
          {items.map((item) => {
            const current = [Number(item.latitude), Number(item.longitude)];
            const path = (item.history || []).map((point) => [Number(point.latitude), Number(point.longitude)]);
            const last = path[path.length - 1];
            if (!last || last[0] !== current[0] || last[1] !== current[1]) path.push(current);
            return <Fragment key={item.run_id}>
              {path.length > 1 && <Polyline positions={path} pathOptions={{ color: '#13a45e', weight: 6, opacity: 0.9 }} />}
              <Marker position={current} icon={truckIcon}>
                <Popup><strong>{item.driver_name}</strong><br />{item.route_name}<br />GPS: {current[0].toFixed(6)}, {current[1].toFixed(6)}<br />Atualizado: {formatLocationTime(item.recorded_at)}</Popup>
              </Marker>
            </Fragment>;
          })}
        </MapContainer>
      </div>
      <div className="live-cards">{items.map((item) => <article className="panel location" key={item.run_id}>
        <div><h3>{item.driver_name} · {item.route_name}</h3><p>Latitude {Number(item.latitude).toFixed(6)} · Longitude {Number(item.longitude).toFixed(6)}</p><p>Último sinal: {formatLocationTime(item.recorded_at)} · {item.history?.length || 1} pontos no trajeto</p></div>
        <span className="badge live-badge">Em andamento</span>
      </article>)}</div>
    </> : <div className="panel empty">Nenhum motorista está compartilhando localização. O mapa mostrará o motorista assim que o app enviar o primeiro ponto GPS.</div>}
  </>;
}

const truckIcon = L.divIcon({
  className: 'truck-map-icon',
  html: '<span aria-hidden="true">🚛</span>',
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});

function FollowLivePosition({ items }) {
  const map = useMap();
  useEffect(() => {
    const trackPoints = items.flatMap((item) => [
      ...(item.history || []).map((point) => [Number(point.latitude), Number(point.longitude)]),
      [Number(item.latitude), Number(item.longitude)],
    ]).filter(([latitude, longitude]) => Number.isFinite(latitude) && Number.isFinite(longitude));
    if (trackPoints.length === 1) map.setView(trackPoints[0], 16, { animate: true });
    else if (trackPoints.length > 1) map.fitBounds(trackPoints, { padding: [44, 44], maxZoom: 16 });
  }, [items, map]);
  return null;
}

function formatLocationTime(value) {
  if (!value) return 'sem horário';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('pt-BR');
}

function EditorDialog({ dialog, users, onClose, onSubmit }) {
  const item = dialog.item;
  const drivers = users.filter((person) => person.tipo === 'motorista' && person.ativo);
  const title = dialog.kind === 'route' ? (item ? 'Editar rota' : 'Nova rota')
    : dialog.kind === 'request' ? 'Atualizar coleta especial'
      : dialog.kind === 'notice' ? 'Publicar aviso' : (item ? 'Editar acesso' : 'Criar acesso');
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="editor-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></div>
      <form onSubmit={onSubmit}>
        {dialog.kind === 'route' && <div className="form-grid">
          <Field label="Nome da rota" name="nome" defaultValue={item?.nome} required />
          <Field label="Bairro" name="bairro" defaultValue={item?.bairro} required />
          <Field className="wide" label="Ruas (separe por vírgulas)" name="ruas" defaultValue={(item?.ruas || []).join(', ')} required />
          <label>Motorista<select name="motorista_id" defaultValue={item?.motorista_id || ''}><option value="">Sem motorista</option>{drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.nome}</option>)}</select></label>
          <Field label="Horário" name="horario" type="time" defaultValue={item?.horario} />
          <fieldset className="wide"><legend>Dias da coleta</legend><div className="day-list">{weekdays.map((day, index) => <label key={day}><input type="checkbox" name="dias_semana" value={index + 1} defaultChecked={(item?.dias_semana || []).includes(index + 1)} />{day}</label>)}</div></fieldset>
        </div>}
        {dialog.kind === 'user' && <div className="form-grid">
          <Field className="wide" label="Nome" name="nome" defaultValue={item?.nome} required />
          <Field label="E-mail ou CPF" name="email" defaultValue={item?.email} required />
          <Field label="Telefone" name="telefone" defaultValue={item?.telefone} />
          <Field label="Veículo" name="caminhao" defaultValue={item?.caminhao} />
          <Field className="wide" label={item ? 'Nova senha (opcional)' : 'Senha (mínimo 8 caracteres)'} name="senha" type="password" required={!item} minLength={8} />
          <label>Perfil<select name="tipo" defaultValue={item?.tipo || dialog.role || 'motorista'}><option value="usuario">Cidadão</option><option value="motorista">Motorista</option><option value="adm">Administrador</option></select></label>
          {item && <label>Acesso ativo<select name="ativo" defaultValue={String(item.ativo)}><option value="true">Ativo</option><option value="false">Desativado</option></select></label>}
        </div>}
        {dialog.kind === 'request' && <div className="form-grid">
          <p className="muted wide">Solicitante: {item.citizen_name} · {item.address}</p>
          <label>Situação<select name="status" defaultValue={item.status}><option value="recebida">Recebida</option><option value="em_analise">Em análise</option><option value="agendada">Agendada</option><option value="concluida">Concluída</option></select></label>
          <Field label="Agendamento" name="agendada_para" defaultValue={item.scheduled_for} />
          <label className="wide">Resposta ao cidadão<textarea name="resposta" defaultValue={item.response || ''} /></label>
        </div>}
        {dialog.kind === 'notice' && <div className="form-grid">
          <Field className="wide" label="Título" name="titulo" required />
          <label className="wide">Mensagem<textarea name="mensagem" required /></label>
        </div>}
        <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose}>Cancelar</button><button className="primary">Salvar</button></div>
      </form>
    </section>
  </div>;
}

function Field({ label, name, className = '', ...props }) {
  return <label className={className}>{label}<input name={name} {...props} /></label>;
}

function ProfileDialog({ user, onClose, onLogout }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="editor-dialog profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title">
      <div className="dialog-head"><h2 id="profile-title">Meu perfil</h2><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></div>
      <p><strong>{user.nome}</strong></p><p className="muted">{user.email}</p>
      <div className="dialog-actions"><button className="danger" onClick={onLogout}>Sair da conta</button></div>
    </section>
  </div>;
}
