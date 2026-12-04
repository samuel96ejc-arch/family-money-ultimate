import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  memo,
} from 'react';

import {
  Trash2,
  Wallet,
  X,
  ChevronRight,
  ArrowLeft,
  CloudLightning,
  Calendar,
  Zap,
  AlertTriangle,
  UserPlus,
  Pencil,
  Check,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  Sparkles,
  ShieldCheck,
  Layers,
  Percent,
  Hash,
} from 'lucide-react';

import { initializeApp } from 'firebase/app';

import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';

import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  query,
  where,


} from 'firebase/firestore';

// ------------------------------------------------------------------
// TU NUEVA LLAVE ACTIVA DE FIREBASE (Configurada y blindada de forma segura)
// ------------------------------------------------------------------

const firebaseConfig = {
  apiKey: 'AIzaSyCWGb333yjJwWQIdtsC7TlJi6tz18p5klI',
  authDomain: 'family-money-c3a57.firebaseapp.com',
  projectId: 'family-money-c3a57',
  storageBucket: 'family-money-c3a57.firebasestorage.app',
  messagingSenderId: '208864806729',
  appId: '1:208864806729:web:a97b814cb536075110bc98',
  measurementId: 'G-F82ZBMZSXL',
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Caché en el teléfono: al volver a abrir la app, Firestore no tiene que bajar todo otra vez.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Ahorro de lecturas (plan gratuito: 50.000 por día). La app NO baja todo el historial: el bot guarda
// cada madrugada en config/saldos_corte el saldo de cada cuenta antes de una fecha (hoy − 45 días) y la
// app solo baja los movimientos posteriores a esa fecha (en tiempo real).
const valorMov = (t) => (t.tipo === 'venta' ? t.pesos || 0 : -(t.valorAbono || 0));

// ID COMPARTIDO PARA LA SINCRONIZACIÓN ENTRE DISPOSITIVOS
const SHARED_ACCOUNT_ID = 'cuenta_principal_family_money';

// ------------------------------------------------------------------
// FORMATEADORES GLOBALES SINGLETON (Evita recrear Intl en cada render/tecla)
// ------------------------------------------------------------------
const CURRENCY_FORMATTER = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const DECIMAL_FORMATTER = new Intl.NumberFormat('es-CO', {
  style: 'decimal',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const formato = (v) => CURRENCY_FORMATTER.format(Number.isFinite(v) ? v : 0);
const formatoSimple = (v) =>
  DECIMAL_FORMATTER.format(Number.isFinite(v) ? v : 0);

// Utilidad para obtener fecha ISO YYYY-MM-DD desde un registro existente
const resolveFechaIso = (t) => {
  if (t.fechaIso) return t.fechaIso;
  if (t.fecha && t.fecha.includes('/')) {
    const parts = t.fecha.split('/');
    if (parts.length === 3) {
      const [day, month, year] = parts;
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }
  }
  if (t.timestamp) {
    return new Date(t.timestamp).toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
};

export default function App() {
  const [user, setUser] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [clientsConfig, setClientsConfig] = useState([]);
  const [clientsRates, setClientsRates] = useState({});
  const [view, setView] = useState('dashboard');
  const [selectedClient, setSelectedClient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [desdeIso, setDesdeIso] = useState(null);
  const [corte, setCorte] = useState(null);

  useEffect(() => {
    signInAnonymously(auth).catch((error) => {
      console.error('Error Auth:', error);

      if (error.code === 'auth/admin-restricted-operation') {
        setErrorMsg(
          'Error: El inicio de sesión Anónimo está desactivado en tu consola de Firebase. Debes activarlo para ingresar.'
        );
      } else if (error.code === 'auth/api-key-not-valid') {
        setErrorMsg(
          'Error: La clave de API es inválida o está restringida en Google Cloud Console.'
        );
      } else {
        setErrorMsg(
          `Error de conexión Firebase: ${error.message} (${error.code})`
        );
      }

      setLoading(false);
    });

    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!user) return;

    const configRef = doc(
      db,
      'users',
      SHARED_ACCOUNT_ID,
      'config',
      'clients_v5_tricolor'
    );

    const defaultClients = [
      { name: 'Neyra', includeInTotal: true, tableType: 'percentage' },
      { name: 'Alberto', includeInTotal: true, tableType: 'percentage' },
      { name: 'Aura', includeInTotal: true, tableType: 'percentage' },
      { name: 'Leo', includeInTotal: true, tableType: 'percentage' },
      { name: 'Orfa', includeInTotal: true, tableType: 'percentage' },
      { name: 'Adrián', includeInTotal: true, tableType: 'multiplier' },
      { name: 'Johana', includeInTotal: true, tableType: 'multiplier' },
      { name: 'Andrés', includeInTotal: false, tableType: 'multiplier' },
    ];

    const unsubscribeConfig = onSnapshot(
      configRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const docData = docSnap.data() || {};
          const data = docData.list || [];
          setClientsConfig(data.length < 3 ? defaultClients : data);
          if (docData.rates && typeof docData.rates === 'object') {
            setClientsRates(docData.rates);
          }
        } else {
          setDoc(configRef, { list: defaultClients, rates: {} });
          setClientsConfig(defaultClients);
        }
      },
      (err) => console.error(err)
    );

    // Corte de saldos que el bot calcula cada madrugada: saldo de cada cuenta ANTES de «corte» (1 lectura).
    const unsubscribeCorte = onSnapshot(
      doc(db, 'users', SHARED_ACCOUNT_ID, 'config', 'saldos_corte'),
      (d) => {
        if (d.exists() && d.data().corte) {
          const c = d.data();
          setCorte({ corte: c.corte, saldos: c.saldos || {} });
          setDesdeIso((x) => (x && x <= c.corte ? x : c.corte));
        } else {
          setErrorMsg('Falta el corte de saldos. Avísele a soporte para que lo genere.');
          setLoading(false);
        }
      },
      (err) => console.error(err)
    );

    return () => {
      unsubscribeConfig();
      unsubscribeCorte();
    };
  }, [user]);

  // Solo los movimientos desde «desdeIso» (en tiempo real), nunca el historial completo.
  useEffect(() => {
    if (!user || !desdeIso) return;
    const transRef = collection(db, 'users', SHARED_ACCOUNT_ID, 'transactions');
    return onSnapshot(
      query(transRef, where('fechaIso', '>=', desdeIso)),
      (snapshot) => {
        const data = snapshot.docs.map((docItem) => ({ id: docItem.id, ...docItem.data() }));
        data.sort((a, b) => a.timestamp - b.timestamp);
        setTransactions(data);
        setLoading(false);
        setSyncStatus('saved');
        setTimeout(() => setSyncStatus('idle'), 2000);
      },
      () => {
        setErrorMsg('Error de sincronización con la base de datos.');
        setLoading(false);
      }
    );
  }, [user, desdeIso]);

  // Saldo anterior a «desdeIso» = corte − lo que hay entre desdeIso y el corte (si se pidió ver más atrás)
  const anteriores = useMemo(() => {
    if (!corte) return {};
    const m = { ...corte.saldos };
    for (const t of transactions) if (t.cliente && t.fechaIso < corte.corte) m[t.cliente] = (m[t.cliente] || 0) - valorMov(t);
    return m;
  }, [corte, transactions]);

  // Saldo actual = saldo al corte + todo lo cargado desde el corte
  const getSaldoCliente = useCallback(
    (nombre) => {
      let s = corte?.saldos?.[nombre] || 0;
      for (const t of transactions) if (t.cliente === nombre && t.fechaIso >= (corte?.corte || '')) s += valorMov(t);
      return s;
    },
    [corte, transactions]
  );

  const clientTransactions = useMemo(() => {
    if (!selectedClient) return [];
    return transactions.filter((t) => t.cliente === selectedClient.name);
  }, [transactions, selectedClient]);

  // «Ver anteriores»: amplía la ventana 60 días más (para todos), sin bajar el historial completo
  const verAnteriores = useCallback(() => {
    setDesdeIso((d) => {
      const x = new Date(`${d}T12:00:00Z`);
      x.setUTCDate(x.getUTCDate() - 60);
      return x.toISOString().slice(0, 10);
    });
  }, []);

  const agregarClienteNuevo = useCallback(
    async (nombre, tipoTabla) => {
      if (!nombre.trim()) return;

      setSyncStatus('syncing');

      const newList = [
        ...clientsConfig,
        { name: nombre.trim(), includeInTotal: true, tableType: tipoTabla },
      ];

      await setDoc(
        doc(db, 'users', SHARED_ACCOUNT_ID, 'config', 'clients_v5_tricolor'),
        { list: newList },
        { merge: true }
      );
    },
    [clientsConfig]
  );

  // Guardar tasa globalmente en Firestore para sincronizar entre computador y celular
  const updateClientRateGlobal = useCallback(
    async (clientName, newRateValue) => {
      if (!clientName) return;
      try {
        localStorage.setItem(`factor_${clientName}`, String(newRateValue));
        await setDoc(
          doc(db, 'users', SHARED_ACCOUNT_ID, 'config', 'clients_v5_tricolor'),
          {
            rates: {
              [clientName]: String(newRateValue),
            },
          },
          { merge: true }
        );
      } catch (e) {
        console.error('Error al sincronizar tasa:', e);
      }
    },
    []
  );

  const handleSelectClient = useCallback((c) => {
    setSelectedClient(c);
    setView('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBackToDashboard = useCallback(() => {
    setSelectedClient(null);
    setView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (loading || (user && !corte && !errorMsg))
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-white gap-4">
        <div className="relative flex items-center justify-center">
          <div className="h-14 w-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center animate-pulse">
            <Wallet className="w-7 h-7 text-indigo-400" />
          </div>
          <div className="absolute -inset-2 rounded-3xl border-2 border-indigo-500/40 border-t-transparent animate-spin"></div>
        </div>
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
          Sincronizando Bóveda Financiera...
        </p>
      </div>
    );

  if (errorMsg)
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 p-6">
        <div className="bg-slate-900 p-7 rounded-3xl shadow-2xl max-w-sm border border-rose-500/30 text-center flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
            <AlertTriangle className="w-7 h-7 text-rose-400 animate-bounce" />
          </div>

          <h2 className="text-white font-bold text-lg">
            Puerta de Enlace Cerrada
          </h2>

          <p className="text-slate-300 text-sm font-medium leading-relaxed">
            {errorMsg}
          </p>

          <div className="text-left bg-slate-950/90 border border-slate-800 p-3.5 rounded-xl text-xs font-mono text-slate-400">
            Verifica la configuración de autenticación anónima y reglas en tu
            consola de Firebase y Google Cloud.
          </div>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-16 relative selection:bg-indigo-600 selection:text-white">
      {/* Decoración ambiental sutil */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-gradient-to-b from-indigo-950/5 via-slate-900/0 to-transparent -z-10" />

      {/* Indicador flotante de sincronización */}
      <div
        className={`fixed bottom-5 right-5 z-50 transition-all duration-300 transform ${
          syncStatus === 'saved' || syncStatus === 'syncing'
            ? 'translate-y-0 opacity-100'
            : 'translate-y-3 opacity-0 pointer-events-none'
        }`}
      >
        <div className="bg-slate-900/95 backdrop-blur-md text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-xl border border-slate-700/80 flex items-center gap-2">
          <CloudLightning
            className={`w-3.5 h-3.5 ${
              syncStatus === 'syncing'
                ? 'text-amber-400 animate-spin'
                : 'text-emerald-400'
            }`}
          />
          <span>
            {syncStatus === 'syncing'
              ? 'Sincronizando nube...'
              : 'Sincronizado en tiempo real'}
          </span>
        </div>
      </div>

      {view === 'dashboard' ? (
        <Dashboard
          clientsConfig={clientsConfig}
          getSaldo={getSaldoCliente}
          onSelect={handleSelectClient}
          onAddClient={agregarClienteNuevo}
        />
      ) : (
        <ClientDetail
          clientObj={selectedClient}
          globalRate={clientsRates[selectedClient.name]}
          onUpdateGlobalRate={updateClientRateGlobal}
          transactions={clientTransactions}
          saldoInicial={anteriores[selectedClient.name] || 0}
          desdeIso={desdeIso}
          onVerAnteriores={verAnteriores}
          saldoTotal={getSaldoCliente(selectedClient.name)}
          onBack={handleBackToDashboard}
          setSyncStatus={setSyncStatus}
        />
      )}
    </div>
  );
}

// ==================================================================
// DASHBOARD PRINCIPAL (Diseño Fintech Ejecutivo)
// ==================================================================
const Dashboard = memo(function Dashboard({
  clientsConfig,
  getSaldo,
  onSelect,
  onAddClient,
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientType, setNewClientType] = useState('percentage');

  const regularClients = useMemo(
    () => clientsConfig.filter((c) => c.includeInTotal),
    [clientsConfig]
  );

  const specialClients = useMemo(
    () => clientsConfig.filter((c) => !c.includeInTotal),
    [clientsConfig]
  );

  const saldoGlobal = useMemo(
    () => regularClients.reduce((acc, c) => acc + getSaldo(c.name), 0),
    [regularClients, getSaldo]
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!newClientName.trim()) return;
    onAddClient(newClientName, newClientType);
    setIsAdding(false);
    setNewClientName('');
  };

  return (
    <div className="max-w-xl mx-auto px-4 pt-5 sm:pt-8">
      {/* Tarjeta Principal de Balance Global */}
      <header className="relative rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-7 shadow-2xl shadow-slate-900/15 border border-slate-800 overflow-hidden mb-7">
        {/* Efectos de luz de fondo */}
        <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 w-44 h-44 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        {/* Barra superior de identidad */}
        <div className="relative flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center shadow-inner">
              <Wallet className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <span className="text-xs font-bold tracking-wider uppercase text-slate-300 block">
                Family Money
              </span>
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" /> Cloud Sync
                Activo
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            Modo Rápido
          </span>
        </div>

        {/* Balance Total */}
        <div className="relative">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400 mb-1">
            Balance Total General
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-white">
            {formato(saldoGlobal)}
          </h1>
        </div>

        {/* Pie de tarjeta con resumen */}
        <div className="relative mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>{regularClients.length} cuentas principales</span>
          </div>
          <span className="text-[11px] text-slate-400">
            *Excluye cuentas especiales
          </span>
        </div>
      </header>

      {/* Sección de Cuentas Principales */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1 mb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Cartera Principal
          </h2>
          <span className="text-[11px] font-medium text-slate-400">
            Toca un cliente para operar
          </span>
        </div>

        <div className="space-y-2.5">
          {regularClients.map((c) => (
            <ClientCard
              key={c.name}
              client={c}
              saldo={getSaldo(c.name)}
              onClick={onSelect}
            />
          ))}
        </div>
      </section>

      {/* Sección de Cuentas Especiales */}
      {specialClients.length > 0 && (
        <section className="mt-7 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Cuentas Especiales
            </h2>
            <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
              Independientes del total
            </span>
          </div>

          <div className="space-y-2.5">
            {specialClients.map((c) => (
              <ClientCard
                key={c.name}
                client={c}
                saldo={getSaldo(c.name)}
                onClick={onSelect}
                special
              />
            ))}
          </div>
        </section>
      )}

      {/* Creación de Nuevo Cliente */}
      <div className="mt-7">
        {isAdding ? (
          <form
            onSubmit={handleSubmit}
            className="bg-white p-5 rounded-2xl shadow-lg shadow-slate-200/60 border border-slate-200 transition-all"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600" />
                Registrar Nuevo Cliente
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAdding(false);
                  setNewClientName('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-1.5">
                Nombre del Cliente
              </label>
              <input
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/15 outline-none transition-all"
                placeholder="Ej. Carlos, María..."
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="mb-4">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 block mb-1.5">
                Modalidad de Cálculo
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewClientType('percentage')}
                  className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                    newClientType === 'percentage'
                      ? 'bg-indigo-50/70 border-indigo-500 text-indigo-900 shadow-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5 text-indigo-600" />
                    Porcentaje
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Sencilla (Estilo Neyra)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewClientType('multiplier')}
                  className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                    newClientType === 'multiplier'
                      ? 'bg-indigo-50/70 border-indigo-500 text-indigo-900 shadow-sm'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span className="text-xs font-bold flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5 text-indigo-600" />
                    Multiplicador
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Compleja (Estilo Adrián)
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-slate-900 hover:bg-indigo-600 text-white py-2.5 px-4 rounded-xl font-bold text-sm shadow-md transition-colors"
            >
              Crear Cuenta de Cliente
            </button>
          </form>
        ) : (
          <button
            onClick={() => setIsAdding(true)}
            className="w-full py-3.5 px-4 bg-white hover:bg-indigo-50/50 border border-dashed border-slate-300 hover:border-indigo-400 text-slate-700 hover:text-indigo-600 rounded-2xl font-bold text-sm flex justify-center items-center gap-2 shadow-xs transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Agregar Nuevo Cliente
          </button>
        )}
      </div>
    </div>
  );
});

const ClientCard = memo(function ClientCard({
  client,
  saldo,
  onClick,
  special,
}) {
  const isPositive = saldo > 0;
  const isNegative = saldo < 0;

  return (
    <button
      onClick={() => onClick(client)}
      className={`group w-full bg-white hover:bg-slate-50/80 p-4 rounded-2xl border transition-all duration-200 flex justify-between items-center cursor-pointer shadow-xs hover:shadow-md ${
        special
          ? 'border-amber-200/90 hover:border-amber-400'
          : 'border-slate-200/80 hover:border-indigo-300'
      }`}
    >
      <div className="flex items-center gap-3.5">
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-base shadow-xs transition-transform group-hover:scale-105 ${
            special
              ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white'
              : 'bg-gradient-to-br from-slate-800 to-indigo-950 text-white'
          }`}
        >
          {client.name[0]?.toUpperCase()}
        </div>

        <div className="text-left">
          <h3 className="font-bold text-slate-900 text-base leading-tight group-hover:text-indigo-700 transition-colors">
            {client.name}
          </h3>
          <div className="flex items-center gap-1.5 mt-1">
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-wide ${
                client.tableType === 'percentage'
                  ? 'bg-slate-100 text-slate-600'
                  : 'bg-indigo-50 text-indigo-700'
              }`}
            >
              {client.tableType === 'percentage'
                ? '% Descuento'
                : '× Multiplicador'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="text-right">
          <p
            className={`font-extrabold text-base sm:text-lg tabular-nums ${
              isPositive
                ? 'text-slate-900'
                : isNegative
                ? 'text-emerald-600'
                : 'text-slate-400'
            }`}
          >
            {formato(saldo)}
          </p>
          <span className="text-[10px] font-medium text-slate-400 block">
            {isPositive ? 'Por cobrar' : isNegative ? 'A favor' : 'Al día'}
          </span>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
      </div>
    </button>
  );
});

// ==================================================================
// FORMULARIO AISLADO Y MEMOIZADO (CERO RE-RENDERS EN LA TABLA AL ESCRIBIR)
// ==================================================================
const TransactionForm = memo(function TransactionForm({
  clientObj,
  globalRate,
  onUpdateGlobalRate,
  editingTx,
  onCancelEdit,
  onSaveNew,
  onSaveEdit,
}) {
  const defaultClientRate =
    clientObj.tableType === 'percentage' ? '6' : '10';

  // Inicializar con tasa global de Firestore, o respaldo local, o valor por defecto
  const [factor, setFactor] = useState(() => {
    if (globalRate !== undefined && globalRate !== null && globalRate !== '') {
      return String(globalRate);
    }
    const savedFactor = localStorage.getItem(`factor_${clientObj.name}`);
    return savedFactor ? savedFactor : defaultClientRate;
  });

  const isTypingFactorRef = useRef(false);
  const debounceRateTimerRef = useRef(null);

  // Sincronizar cuando llega un cambio de tasa desde la nube (ej. cambiado en otro dispositivo)
  useEffect(() => {
    if (
      !editingTx &&
      !isTypingFactorRef.current &&
      globalRate !== undefined &&
      globalRate !== null &&
      globalRate !== ''
    ) {
      setFactor(String(globalRate));
      localStorage.setItem(`factor_${clientObj.name}`, String(globalRate));
    }
  }, [globalRate, clientObj.name, editingTx]);

  useEffect(() => {
    return () => {
      if (debounceRateTimerRef.current) {
        clearTimeout(debounceRateTimerRef.current);
      }
    };
  }, []);

  const handleFactorChange = (e) => {
    const newVal = e.target.value;
    setFactor(newVal);

    // Si no estamos editando una fila histórica, sincronizamos la tasa globalmente con debounce
    if (!editingTx) {
      isTypingFactorRef.current = true;
      localStorage.setItem(`factor_${clientObj.name}`, newVal);

      if (debounceRateTimerRef.current) {
        clearTimeout(debounceRateTimerRef.current);
      }

      debounceRateTimerRef.current = setTimeout(() => {
        isTypingFactorRef.current = false;
        if (newVal !== '' && !isNaN(Number(newVal))) {
          onUpdateGlobalRate(clientObj.name, newVal);
        }
      }, 450);
    }
  };

  const handleFactorBlur = () => {
    if (!editingTx) {
      if (debounceRateTimerRef.current) {
        clearTimeout(debounceRateTimerRef.current);
      }
      isTypingFactorRef.current = false;
      if (factor !== '' && !isNaN(Number(factor))) {
        onUpdateGlobalRate(clientObj.name, factor);
      }
    }
  };

  const [fechaManual, setFechaManual] = useState(
    () => new Date().toISOString().split('T')[0]
  );
  const [fastInput, setFastInput] = useState('');
  const fastInputRef = useRef(null);

  // Cuando el usuario pulsa "Editar (Lápiz)" en una fila, subimos sus datos al formulario
  useEffect(() => {
    if (editingTx) {
      setFechaManual(resolveFechaIso(editingTx));
      if (editingTx.tasa !== undefined && editingTx.tasa !== null) {
        setFactor(String(editingTx.tasa));
      }
      if (editingTx.tipo === 'abono') {
        const abonoVal =
          editingTx.valorAbono || Math.abs(editingTx.valorReal) || 0;
        setFastInput(String(-Math.abs(abonoVal)));
      } else {
        const ventaVal = editingTx.monto ?? editingTx.pesos ?? 0;
        setFastInput(String(ventaVal));
      }

      setTimeout(() => {
        if (fastInputRef.current) {
          fastInputRef.current.focus();
          fastInputRef.current.select();
        }
      }, 30);
    } else {
      const rateToRestore =
        globalRate !== undefined && globalRate !== null && globalRate !== ''
          ? String(globalRate)
          : localStorage.getItem(`factor_${clientObj.name}`) ||
            defaultClientRate;
      setFactor(rateToRestore);
      setFastInput('');
    }
  }, [editingTx, clientObj.name, globalRate, defaultClientRate]);

  // Vista previa instantánea y ligera del cálculo mientras escribe (solo re-renderiza este pequeño formulario)
  const livePreview = useMemo(() => {
    if (!fastInput || fastInput === '-' || isNaN(Number(fastInput))) {
      return null;
    }
    const val = parseFloat(fastInput);
    if (!val) return null;
    const isAbono = val < 0;
    const absVal = Math.abs(val);
    const f = parseFloat(factor) || 0;

    if (isAbono) {
      return {
        isAbono: true,
        label: 'Abono a cuenta',
        resultPesos: -absVal,
      };
    }

    const pesosCalc =
      clientObj.tableType === 'percentage'
        ? absVal * (1 - f / 100)
        : absVal * f;

    return {
      isAbono: false,
      label:
        clientObj.tableType === 'percentage'
          ? `Divisa (${formatoSimple(absVal)} con -${f}%)`
          : `Divisa (${formatoSimple(absVal)} × ${f})`,
      resultPesos: pesosCalc,
    };
  }, [fastInput, factor, clientObj.tableType]);

  const executeSubmit = async () => {
    if (!fastInput || fastInput === '-') return;
    const val = parseFloat(fastInput);
    if (isNaN(val) || val === 0) return;

    const isAbono = val < 0;
    const absVal = Math.abs(val);
    const f = parseFloat(factor) || 0;
    const tipoOp = isAbono ? 'abono' : 'venta';

    let pesosCalc = 0;
    if (!isAbono) {
      if (clientObj.tableType === 'percentage') {
        // Tabla Sencilla (Neyra): Descontar el porcentaje de forma rápida
        pesosCalc = absVal * (1 - f / 100);
      } else {
        // Tabla Compleja (Adrián/Andrés): Multiplicar por la tasa
        pesosCalc = absVal * f;
      }
    }

    const desc = isAbono ? 'Abono' : 'Divisa';
    const montoVal = isAbono ? 0 : absVal;
    const abonoVal = isAbono ? absVal : 0;

    // Limpiar input inmediatamente para sensación instantánea (0 lag)
    setFastInput('');

    if (editingTx) {
      await onSaveEdit(editingTx.id, {
        tipoOp,
        monto: montoVal,
        tasa: f,
        pesosCalc,
        valAbono: abonoVal,
        desc,
        fechaManual,
      });
    } else {
      // Asegurar que la tasa usada quede persistida globalmente
      if (factor !== '' && !isNaN(Number(factor))) {
        onUpdateGlobalRate(clientObj.name, factor);
      }
      await onSaveNew({
        tipoOp,
        monto: montoVal,
        tasa: f,
        pesosCalc,
        valAbono: abonoVal,
        desc,
        fechaManual,
      });
    }

    setTimeout(() => {
      if (fastInputRef.current) fastInputRef.current.focus();
    }, 10);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      executeSubmit();
    } else if (e.key === 'Escape' && editingTx) {
      e.preventDefault();
      onCancelEdit();
    }
  };

  const isEditing = Boolean(editingTx);

  return (
    <div
      className={`rounded-3xl p-5 sm:p-6 shadow-xl transition-all duration-200 mb-6 border ${
        isEditing
          ? 'bg-amber-50/60 border-amber-300 shadow-amber-900/5 ring-2 ring-amber-400/30'
          : 'bg-white border-slate-200/90 shadow-slate-900/5'
      }`}
    >
      {/* Cabecera del Formulario */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full ${
              isEditing
                ? 'bg-amber-500 text-white shadow-xs'
                : 'bg-indigo-600 text-white shadow-xs'
            }`}
          >
            {isEditing ? (
              <>
                <Pencil className="w-3 h-3" /> Editando Registro
              </>
            ) : (
              <>
                <Zap className="w-3 h-3 text-amber-300 fill-current" /> Modo
                Rápido Instantáneo
              </>
            )}
          </span>
        </div>

        {isEditing ? (
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-rose-600 bg-white hover:bg-rose-50 px-2.5 py-1 rounded-lg border border-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Cancelar
          </button>
        ) : (
          <span className="text-[11px] font-medium text-slate-400">
            Enter para guardar
          </span>
        )}
      </div>

      {/* Controles de Fecha y Tasa / Porcentaje */}
      <div className="grid grid-cols-12 gap-3 mb-4">
        <div className="col-span-7 sm:col-span-8">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
            Fecha de Operación
          </label>
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/90 focus-within:border-indigo-500 focus-within:bg-white focus-within:ring-3 focus-within:ring-indigo-500/15 rounded-xl px-3 py-2.5 transition-all">
            <Calendar className="w-4 h-4 text-indigo-500 shrink-0" />
            <input
              type="date"
              value={fechaManual}
              onChange={(e) => setFechaManual(e.target.value)}
              className="bg-transparent w-full outline-none font-bold text-slate-800 text-sm"
            />
          </div>
        </div>

        <div className="col-span-5 sm:col-span-4">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
            {clientObj.tableType === 'percentage' ? '% Descuento' : 'Tasa (×)'}
          </label>
          <div className="relative flex items-center bg-slate-50 border border-slate-200/90 focus-within:border-indigo-500 focus-within:bg-white focus-within:ring-3 focus-within:ring-indigo-500/15 rounded-xl px-3 py-2 transition-all">
            <input
              type="number"
              step="any"
              value={factor}
              onChange={handleFactorChange}
              onBlur={handleFactorBlur}
              className="w-full bg-transparent text-center font-extrabold text-lg text-indigo-700 outline-none tabular-nums"
            />
            <span className="text-xs font-bold text-slate-400 select-none">
              {clientObj.tableType === 'percentage' ? '%' : '×'}
            </span>
          </div>
        </div>
      </div>

      {/* Input Principal de Monto */}
      <div className="relative">
        <input
          ref={fastInputRef}
          type="number"
          step="any"
          value={fastInput}
          onChange={(e) => setFastInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Escribe monto o -abono..."
          className={`w-full py-4 px-4 text-2xl sm:text-3xl font-extrabold text-center rounded-2xl outline-none transition-all tabular-nums placeholder:text-slate-300 placeholder:font-semibold placeholder:text-lg ${
            isEditing
              ? 'bg-white border-2 border-amber-400 focus:border-amber-500 focus:ring-4 focus:ring-amber-500/15 text-slate-900'
              : 'bg-slate-50 focus:bg-white border-2 border-slate-200 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/15 text-slate-900'
          }`}
          autoFocus
        />

        {/* Vista Previa Dinámica en Tiempo Real */}
        {livePreview && (
          <div
            className={`mt-2.5 px-3.5 py-2 rounded-xl flex items-center justify-between text-xs font-semibold border ${
              livePreview.isAbono
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-indigo-50/80 border-indigo-200/80 text-indigo-900'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {livePreview.isAbono ? (
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
              ) : (
                <ArrowUpRight className="w-4 h-4 text-indigo-600" />
              )}
              {livePreview.label}
            </span>
            <span className="font-extrabold tabular-nums">
              {formato(livePreview.resultPesos)}
            </span>
          </div>
        )}

        {/* Botón de Acción Directa (útil en móvil y escritorio además de Enter) */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={executeSubmit}
            className={`w-full py-3 px-4 rounded-xl font-bold text-sm text-white shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer ${
              isEditing
                ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/20'
                : 'bg-slate-900 hover:bg-indigo-600 shadow-slate-900/10'
            }`}
          >
            <Check className="w-4 h-4" />
            {isEditing
              ? 'Guardar Cambios en Registro'
              : 'Registrar Operación (Enter)'}
          </button>
        </div>

        <p className="mt-2.5 text-center text-[11px] text-slate-400 font-medium">
          Tip: Ingresa número positivo para{' '}
          <strong className="text-slate-600">Divisa</strong> o negativo{' '}
          <strong className="text-emerald-600">(-monto)</strong> para{' '}
          <strong className="text-emerald-600">Abono</strong>.
        </p>
      </div>
    </div>
  );
});

// ==================================================================
// FILA Y TABLA MEMOIZADAS (EVITA RE-RENDERIZAR LA TABLA)
// ==================================================================
const TransactionRow = memo(function TransactionRow({
  t,
  tableType,
  isBeingEdited,
  onEdit,
  onDelete,
}) {
  const isVenta = t.tipo === 'venta';
  const fechaCorta = useMemo(() => {
    if (!t.fecha) return '';
    const parts = t.fecha.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : t.fecha;
  }, [t.fecha]);
  // «Bot · op 8 · Neyra → Eliana · CI 123» → título «Bot · op 8» + detalle pequeño debajo (que pueda partirse en líneas)
  const [descTitulo, descDetalle] = useMemo(() => {
    const d = String(t.descripcion ?? '');
    // Puede venir con prefijo, p. ej. «ANULADA (datos mal) · Bot · op 6 · …» (3-dic)
    const m = /^(?:(.+?) · )?(Bot · (?:op|manual) \S+)(?: · (.+))?$/.exec(d);
    if (!m) return [d, ''];
    // En la propia cuenta del cliente no se repite su nombre («Neyra → Eliana…» → «Eliana…»)
    let det = m[3] ?? '';
    const pref = `${t.cliente ?? ''} → `;
    if (t.cliente && det.startsWith(pref)) det = det.slice(pref.length);
    if (m[1]) det = det ? `${m[1]} · ${det}` : m[1];
    return [m[2], det];
  }, [t.descripcion, t.cliente]);

  return (
    <tr
      className={`transition-colors ${
        isBeingEdited
          ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-300'
          : 'hover:bg-slate-50/90'
      }`}
    >
      {/* Fecha y Tipo */}
      <td className="py-3 pl-2 sm:pl-4 pr-1 sm:pr-1.5 whitespace-nowrap">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span
            className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
              isVenta ? 'bg-indigo-500' : 'bg-emerald-500'
            }`}
          />
          <div>
            <span className="font-bold text-slate-800 text-[11px] sm:text-xs md:text-sm block tabular-nums leading-tight">
              {fechaCorta}
            </span>
            <span
              className={`text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide block leading-tight whitespace-normal break-words max-w-[6.5rem] sm:max-w-[15rem] md:max-w-[20rem] ${
                isVenta ? 'text-slate-400' : 'text-emerald-600'
              }`}
            >
              {descTitulo}
            </span>
            {descDetalle && (
              <span className="block text-[10px] sm:text-[11px] font-medium text-slate-500 leading-snug whitespace-normal break-words max-w-[6.5rem] sm:max-w-[15rem] md:max-w-[20rem] mt-0.5">
                {descDetalle}
              </span>
            )}
          </div>
        </div>
      </td>

      {/* Divisa y Tasa */}
      <td className="py-3 px-1 sm:px-2.5 text-right whitespace-nowrap tabular-nums">
        {isVenta ? (
          <div>
            <span className="font-mono font-semibold text-slate-700 text-[11px] sm:text-xs md:text-sm leading-tight block">
              {formatoSimple(t.monto)}
            </span>
            <span className="block text-[9px] sm:text-[10px] font-mono text-slate-400 leading-tight">
              {tableType === 'percentage' ? `-${t.tasa}%` : `×${t.tasa}`}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-300 font-mono">—</span>
        )}
      </td>

      {/* Pesos */}
      <td
        className={`py-3 px-1 sm:px-2.5 text-right font-bold text-[11px] sm:text-xs md:text-sm whitespace-nowrap tabular-nums ${
          isVenta ? 'text-slate-800' : 'text-emerald-600'
        }`}
      >
        {formato(t.valorReal)}
      </td>

      {/* Acumulado (Completo y Centrado sin recortes) */}
      <td className="py-3 px-1.5 sm:px-4 text-center font-extrabold text-[11px] sm:text-xs md:text-sm text-indigo-950 bg-indigo-50/50 border-x border-indigo-100/80 whitespace-nowrap tabular-nums sm:min-w-[135px]">
        {formato(t.saldoAcumulado)}
      </td>

      {/* Acciones: Editar (Lápiz) + Eliminar (Basurero) */}
      <td className="py-3 pl-0.5 sm:pl-1.5 pr-1 sm:pr-3 text-center whitespace-nowrap">
        <div className="inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={() => onEdit(t)}
            title="Editar registro"
            className={`p-1 sm:p-1.5 rounded-lg transition-colors cursor-pointer ${
              isBeingEdited
                ? 'bg-amber-500 text-white'
                : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(t.id)}
            title="Eliminar registro"
            className="p-1 sm:p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});

// ==================================================================
// DETALLE DEL CLIENTE Y ESTADO DE CUENTA
// ==================================================================
function ClientDetail({
  clientObj,
  globalRate,
  onUpdateGlobalRate,
  transactions,
  saldoInicial = 0,
  desdeIso,
  onVerAnteriores,
  saldoTotal,
  onBack,
  setSyncStatus,
}) {
  const [editingTx, setEditingTx] = useState(null);
  const formContainerRef = useRef(null);

  // === MAQUINA DEL TIEMPO MEMOIZADA CON REORDENAMIENTO CRONOLÓGICO Y SALDOS ACUMULADOS ===
  const displayTransactions = useMemo(() => {
    const transactionsToSort = transactions.map((t) => ({
      ...t,
      sortKey: `${
        t.fechaIso || new Date(t.timestamp).toISOString().split('T')[0]
      }_${t.timestamp}`,
    }));

    // Ordenar cronológicamente (Viejo arriba, nuevo abajo)
    transactionsToSort.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

    // Calcular el saldo histórico acumulado paso a paso fila por fila
    // Empieza en el saldo anterior a los movimientos que se muestran (calculado en el servidor)
    let runningBalance = saldoInicial;
    const transactionsWithBalance = transactionsToSort.map((t) => {
      const valor = t.tipo === 'venta' ? t.pesos || 0 : -(t.valorAbono || 0);
      runningBalance += valor;
      return { ...t, saldoAcumulado: runningBalance, valorReal: valor };
    });

    // INVERTIR: Para visualización, lo más nuevo que ingresaste aparecerá de PRIMERO
    return [...transactionsWithBalance].reverse();
  }, [transactions, saldoInicial]);

  const desdeTexto = desdeIso ? `${desdeIso.slice(8, 10)}/${desdeIso.slice(5, 7)}/${desdeIso.slice(0, 4)}` : '';

  // Guardar nuevo registro en Firestore
  const handleSaveNew = useCallback(
    async ({ tipoOp, monto, tasa, pesosCalc, valAbono, desc, fechaManual }) => {
      setSyncStatus('syncing');
      const [year, month, day] = fechaManual.split('-');
      const fechaLegible = `${day}/${month}/${year}`;

      const nueva = {
        cliente: clientObj.name,
        tipo: tipoOp,
        fecha: fechaLegible,
        fechaIso: fechaManual,
        hora: new Date().toLocaleTimeString('es-CO', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        timestamp: Date.now(),
        descripcion: desc,
        monto,
        tasa,
        pesos: pesosCalc,
        valorAbono: valAbono,
        tableType: clientObj.tableType,
      };

      try {
        await addDoc(
          collection(db, 'users', SHARED_ACCOUNT_ID, 'transactions'),
          nueva
        );
      } catch {
        alert('Error al guardar');
      }
    },
    [clientObj.name, clientObj.tableType, setSyncStatus]
  );

  // Actualizar registro existente en Firestore (Función Modificar / Editar)
  const handleSaveEdit = useCallback(
    async (
      id,
      { tipoOp, monto, tasa, pesosCalc, valAbono, desc, fechaManual }
    ) => {
      setSyncStatus('syncing');
      const [year, month, day] = fechaManual.split('-');
      const fechaLegible = `${day}/${month}/${year}`;

      try {
        await updateDoc(
          doc(db, 'users', SHARED_ACCOUNT_ID, 'transactions', id),
          {
            tipo: tipoOp,
            fecha: fechaLegible,
            fechaIso: fechaManual,
            descripcion: desc,
            monto,
            tasa,
            pesos: pesosCalc,
            valorAbono: valAbono,
            tableType: clientObj.tableType,
          }
        );
        setEditingTx(null);
      } catch {
        alert('Error al actualizar el registro');
      }
    },
    [clientObj.tableType, setSyncStatus]
  );

  const handleSelectEdit = useCallback((tx) => {
    setEditingTx(tx);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingTx(null);
  }, []);

  const eliminar = useCallback(
    async (id) => {
      if (window.confirm('¿Borrar registro? Se recalcularán los saldos.')) {
        setSyncStatus('syncing');
        if (editingTx && editingTx.id === id) {
          setEditingTx(null);
        }
        await deleteDoc(doc(db, 'users', SHARED_ACCOUNT_ID, 'transactions', id));
      }
    },
    [editingTx, setSyncStatus]
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* TARJETA SUPERIOR OSCURA FIJA (STICKY HEADER) — La tabla pasa por debajo al hacer scroll */}
      <div className="sticky top-0 z-30 bg-slate-50/90 backdrop-blur-md pt-2 sm:pt-3 pb-3 px-2 sm:px-4 border-b border-slate-200/70 shadow-sm">
        <div className="max-w-xl md:max-w-3xl mx-auto">
          <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-4 sm:p-5 shadow-xl shadow-slate-900/15 border border-slate-800 relative overflow-hidden">
            <div className="absolute -right-10 -bottom-10 w-36 h-36 rounded-full bg-indigo-500/20 blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:text-white bg-white/10 hover:bg-white/20 border border-white/10 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Clientes</span>
                </button>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-300 block leading-tight">
                    Estado de Cuenta
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-tight">
                    {clientObj.name}
                  </h2>
                </div>
              </div>

              <span className="text-[10px] font-bold text-slate-300 bg-white/10 border border-white/10 px-2.5 py-1 rounded-lg uppercase tracking-wider">
                {clientObj.tableType === 'percentage'
                  ? 'Tabla %'
                  : 'Tabla ×'}
              </span>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Saldo Pendiente (Debe):
              </span>
              <span className="text-2xl sm:text-3xl font-extrabold text-emerald-400 tabular-nums">
                {formato(saldoTotal)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* CONTENIDO DESPLAZABLE (El formulario se oculta al hacer scroll y la tabla pasa por debajo de la tarjeta fija) */}
      <div ref={formContainerRef} className="max-w-xl md:max-w-3xl mx-auto px-2 sm:px-4 pt-4">
        {/* Formulario Aislado de Alto Rendimiento (Crear y Editar) */}
        <TransactionForm
          clientObj={clientObj}
          globalRate={globalRate}
          onUpdateGlobalRate={onUpdateGlobalRate}
          editingTx={editingTx}
          onCancelEdit={handleCancelEdit}
          onSaveNew={handleSaveNew}
          onSaveEdit={handleSaveEdit}
        />

        {/* Tabla de Movimientos e Historial Acumulado */}
        <div className="bg-white rounded-3xl border border-slate-200/90 overflow-hidden shadow-md shadow-slate-200/50">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Historial y Acumulado
              </h3>
            </div>
            <span className="text-[11px] font-medium text-slate-400">
              Recientes primero
            </span>
          </div>

          {displayTransactions.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-400">
                Aún no hay registros para {clientObj.name}.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Usa el cuadro superior para ingresar el primer movimiento.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm border-collapse">
                <thead className="bg-slate-100/80 text-slate-500 font-bold text-[10px] sm:text-[11px] uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 pl-2 sm:pl-4 pr-1 sm:pr-1.5 text-left">
                      Fecha
                    </th>
                    <th className="py-3 px-1 sm:px-2.5 text-right">Divisa</th>
                    <th className="py-3 px-1 sm:px-2.5 text-right">Pesos</th>
                    <th className="py-3 px-1.5 sm:px-4 text-center bg-indigo-50/70 text-indigo-950 border-x border-indigo-100 sm:min-w-[135px]">
                      Acumulado
                    </th>
                    <th className="py-3 pl-0.5 sm:pl-1.5 pr-1 sm:pr-3 text-center">
                      <span className="hidden sm:inline">Acciones</span>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {displayTransactions.map((t) => (
                    <TransactionRow
                      key={t.id}
                      t={t}
                      tableType={clientObj.tableType}
                      isBeingEdited={editingTx?.id === t.id}
                      onEdit={handleSelectEdit}
                      onDelete={eliminar}
                    />
                  ))}
                  <tr className="bg-slate-50/80">
                    <td colSpan={3} className="py-3 pl-2 sm:pl-4 pr-1 text-[11px] sm:text-xs font-bold text-slate-500">
                      Saldo anterior al {desdeTexto}
                    </td>
                    <td className="py-3 px-1.5 sm:px-4 text-center font-extrabold text-[11px] sm:text-xs md:text-sm text-indigo-950 bg-indigo-50/50 border-x border-indigo-100/80 whitespace-nowrap tabular-nums">
                      {formato(saldoInicial)}
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <div className="p-3 text-center border-t border-slate-100">
            <button
              type="button"
              onClick={onVerAnteriores}
              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-4 py-2 rounded-xl cursor-pointer"
            >
              Ver movimientos anteriores al {desdeTexto}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
