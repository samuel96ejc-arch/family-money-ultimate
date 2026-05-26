import React, { useState, useEffect, useRef } from 'react';

import {
  Plus,
  Trash2,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  History,
  X,
  Users,
  ChevronRight,
  CloudLightning,
  Calendar,
  Zap,
  AlertTriangle,
  UserPlus,
} from 'lucide-react';

import { initializeApp } from 'firebase/app';

import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';

import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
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

const db = getFirestore(app);

// ID COMPARTIDO PARA LA SINCRONIZACIÓN ENTRE DISPOSITIVOS

const SHARED_ACCOUNT_ID = 'cuenta_principal_family_money';

export default function App() {
  const [user, setUser] = useState(null);

  const [transactions, setTransactions] = useState([]);

  const [clientsConfig, setClientsConfig] = useState([]);

  const [view, setView] = useState('dashboard');

  const [selectedClient, setSelectedClient] = useState(null);

  const [loading, setLoading] = useState(true);

  const [syncStatus, setSyncStatus] = useState('idle');

  const [errorMsg, setErrorMsg] = useState('');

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
          const data = docSnap.data().list || [];

          setClientsConfig(data.length < 3 ? defaultClients : data);
        } else {
          setDoc(configRef, { list: defaultClients });

          setClientsConfig(defaultClients);
        }
      },
      (err) => console.error(err)
    );

    const transRef = collection(db, 'users', SHARED_ACCOUNT_ID, 'transactions');

    const unsubscribeTrans = onSnapshot(
      transRef,
      (snapshot) => {
        const data = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));

        // Ordenamiento base por timestamp real para un cálculo preciso del acumulado histórico

        data.sort((a, b) => a.timestamp - b.timestamp);

        setTransactions(data);

        setLoading(false);

        setSyncStatus('saved');

        setTimeout(() => setSyncStatus('idle'), 2000);
      },
      (err) => {
        setErrorMsg('Error de sincronización con la base de datos.');

        setLoading(false);
      }
    );

    return () => {
      unsubscribeConfig();
      unsubscribeTrans();
    };
  }, [user]);

  const getSaldoCliente = (nombre) =>
    transactions
      .filter((t) => t.cliente === nombre)
      .reduce(
        (acc, c) =>
          c.tipo === 'venta' ? acc + (c.pesos || 0) : acc - (c.valorAbono || 0),
        0
      );

  const agregarClienteNuevo = async (nombre, tipoTabla) => {
    if (!nombre.trim()) return;

    setSyncStatus('syncing');

    const newList = [
      ...clientsConfig,
      { name: nombre.trim(), includeInTotal: true, tableType: tipoTabla },
    ];

    await setDoc(
      doc(db, 'users', SHARED_ACCOUNT_ID, 'config', 'clients_v5_tricolor'),
      { list: newList }
    );
  };

  const toggleInclusionGlobal = async (clienteObj) => {
    setSyncStatus('syncing');

    const newList = clientsConfig.map((c) =>
      c.name === clienteObj.name
        ? { ...c, includeInTotal: !c.includeInTotal }
        : c
    );

    await setDoc(
      doc(db, 'users', SHARED_ACCOUNT_ID, 'config', 'clients_v5_tricolor'),
      { list: newList }
    );
  };

  if (loading)
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
      </div>
    );

  if (errorMsg)
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-red-50 p-6">
        <div className="bg-white p-6 rounded-2xl shadow-xl max-w-sm border border-red-200 text-center flex flex-col items-center gap-4">
          <AlertTriangle className="w-12 h-12 text-red-500 animate-bounce" />

          <h2 className="text-red-700 font-bold text-lg">
            Puerta de Enlace Cerrada
          </h2>

          <p className="text-gray-600 text-sm font-medium">{errorMsg}</p>

          <div className="text-left bg-gray-50 p-3 rounded-lg text-xs font-mono text-gray-500">
            Lee el chat para ver las 2 acciones exactas que debes activar en tus
            paneles de Firebase y Google Cloud.
          </div>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen bg-gray-100 font-sans text-gray-800 pb-10">
      <div
        className={`fixed top-4 right-4 z-50 transition-all ${
          syncStatus === 'saved' ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="bg-blue-800 text-white text-xs px-3 py-1 rounded-full shadow-lg flex items-center gap-2">
          <CloudLightning className="w-3 h-3 text-yellow-400" /> Sincronizado
        </div>
      </div>

      {view === 'dashboard' ? (
        <Dashboard
          clientsConfig={clientsConfig}
          getSaldo={getSaldoCliente}
          onSelect={(c) => {
            setSelectedClient(c);
            setView('detail');
          }}
          onAddClient={agregarClienteNuevo}
        />
      ) : (
        <ClientDetail
          clientObj={selectedClient}
          transactions={transactions.filter(
            (t) => t.cliente === selectedClient.name
          )}
          saldoTotal={getSaldoCliente(selectedClient.name)}
          onBack={() => {
            setSelectedClient(null);
            setView('dashboard');
          }}
          setSyncStatus={setSyncStatus}
        />
      )}
    </div>
  );
}

function Dashboard({ clientsConfig, getSaldo, onSelect, onAddClient }) {
  const [isAdding, setIsAdding] = useState(false);

  const [newClientName, setNewClientName] = useState('');

  const [newClientType, setNewClientType] = useState('percentage');

  const saldoGlobal = clientsConfig
    .filter((c) => c.includeInTotal)
    .reduce((acc, c) => acc + getSaldo(c.name), 0);

  const handleSubmit = (e) => {
    e.preventDefault();
    onAddClient(newClientName, newClientType);
    setIsAdding(false);
    setNewClientName('');
  };

  const formato = (v) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
    }).format(v);

  return (
    <div className="max-w-md mx-auto">
      {/* Header Tricolor Bandera de Venezuela */}

      <header className="mb-6 rounded-b-3xl shadow-xl overflow-hidden relative">
        <div className="h-24 bg-yellow-400"></div>

        <div className="h-16 bg-blue-700 relative -mt-8 mx-4 rounded-xl shadow-lg flex items-center justify-between px-6 text-white">
          <div>
            <p className="text-xs text-blue-200">TOTAL GLOBAL</p>
            <h1 className="text-2xl font-bold">{formato(saldoGlobal)}</h1>
          </div>

          <Wallet className="w-8 h-8 text-yellow-400" />
        </div>

        <div className="bg-red-600 -mt-8 pt-10 pb-2 px-6 flex justify-between items-center text-white">
          <span className="text-[10px] bg-green-500 text-white font-bold px-2 py-0.5 rounded animate-pulse">
            MODO RÁPIDO UNIVERSAL ✅
          </span>

          <p className="text-red-100 text-[10px]">*Excluye especiales</p>
        </div>
      </header>

      <div className="px-4 space-y-4">
        {clientsConfig
          .filter((c) => c.includeInTotal)
          .map((c) => (
            <ClientCard
              key={c.name}
              client={c}
              saldo={getSaldo(c.name)}
              onClick={onSelect}
            />
          ))}

        {clientsConfig.filter((c) => !c.includeInTotal).length > 0 && (
          <>
            <h2 className="text-red-600 font-bold text-xs mt-4 uppercase tracking-wider">
              Especiales
            </h2>
            {clientsConfig
              .filter((c) => !c.includeInTotal)
              .map((c) => (
                <ClientCard
                  key={c.name}
                  client={c}
                  saldo={getSaldo(c.name)}
                  onClick={onSelect}
                  special
                />
              ))}
          </>
        )}

        {isAdding ? (
          <form
            onSubmit={handleSubmit}
            className="bg-white p-4 rounded-2xl shadow border border-blue-100 mt-4"
          >
            <h3 className="font-bold text-blue-800 mb-2">Nuevo Cliente</h3>

            <input
              className="w-full p-2 border rounded mb-2"
              placeholder="Nombre"
              value={newClientName}
              onChange={(e) => setNewClientName(e.target.value)}
              autoFocus
            />

            <div className="flex gap-2 mb-2">
              <button
                type="button"
                onClick={() => setNewClientType('percentage')}
                className={`flex-1 text-xs p-2 border rounded ${
                  newClientType === 'percentage'
                    ? 'bg-yellow-100 border-yellow-500'
                    : ''
                }`}
              >
                Sencilla (Neyra)
              </button>
              <button
                type="button"
                onClick={() => setNewClientType('multiplier')}
                className={`flex-1 text-xs p-2 border rounded ${
                  newClientType === 'multiplier'
                    ? 'bg-blue-100 border-blue-500'
                    : ''
                }`}
              >
                Compleja (Adrián)
              </button>
            </div>

            <button
              type="submit"
              className="w-full bg-blue-600 text-white p-2 rounded font-bold"
            >
              Crear
            </button>
          </form>
        ) : (
          <button
            onClick={() => setIsAdding(true)}
            className="w-full py-3 border-2 border-dashed border-blue-200 text-blue-600 rounded-xl font-bold flex justify-center items-center gap-2 mt-4 hover:bg-blue-50"
          >
            <UserPlus className="w-5 h-5" /> Agregar Cliente
          </button>
        )}
      </div>
    </div>
  );
}

function ClientCard({ client, saldo, onClick, special }) {
  const formato = (v) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
    }).format(v);

  return (
    <button
      onClick={() => onClick(client)}
      className={`w-full bg-white p-4 rounded-xl shadow-sm border-l-4 flex justify-between items-center ${
        special ? 'border-red-500' : 'border-blue-500'
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-white ${
            special ? 'bg-red-500' : 'bg-blue-600'
          }`}
        >
          {client.name[0]}
        </div>

        <div className="text-left">
          <h3 className="font-bold text-gray-800">{client.name}</h3>
          <span className="text-[10px] text-gray-400 uppercase">
            {client.tableType === 'percentage' ? 'Sencilla' : 'Compleja'}
          </span>
        </div>
      </div>

      <p
        className={`font-bold ${saldo > 0 ? 'text-gray-800' : 'text-blue-600'}`}
      >
        {formato(saldo)}
      </p>
    </button>
  );
}

function ClientDetail({
  clientObj,
  transactions,
  saldoTotal,
  onBack,
  setSyncStatus,
}) {
  // MEMORIA LOCAL DE LA TASA POR CLIENTE (Persiste incluso tras actualizar o cerrar la App)

  const [factor, setFactor] = useState(() => {
    const savedFactor = localStorage.getItem(`factor_${clientObj.name}`);

    return savedFactor
      ? savedFactor
      : clientObj.tableType === 'percentage'
      ? '6'
      : '10';
  });

  useEffect(() => {
    localStorage.setItem(`factor_${clientObj.name}`, factor);
  }, [factor, clientObj.name]);

  const [fechaManual, setFechaManual] = useState(
    new Date().toISOString().split('T')[0]
  );

  // INPUT MODO RÁPIDO UNIVERSAL (Para ingresar uno tras otro dando Enter)

  const [fastInput, setFastInput] = useState('');

  const fastInputRef = useRef(null);

  const formato = (v) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0,
    }).format(v);

  const formatoSimple = (v) =>
    new Intl.NumberFormat('es-CO', {
      style: 'decimal',
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(v);

  // === MAQUINA DEL TIEMPO CON REORDENAMIENTO CRONOLÓGICO Y SALDOS ACUMULADOS ===

  const transactionsToSort = transactions.map((t) => {
    return {
      ...t,

      sortKey: `${
        t.fechaIso || new Date(t.timestamp).toISOString().split('T')[0]
      }_${t.timestamp}`,
    };
  });

  // Ordenar cronológicamente (Viejo arriba, nuevo abajo)

  transactionsToSort.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  // Calcular el saldo histórico acumulado paso a paso fila por fila

  let runningBalance = 0;

  const transactionsWithBalance = transactionsToSort.map((t) => {
    const valor = t.tipo === 'venta' ? t.pesos || 0 : -(t.valorAbono || 0);

    runningBalance += valor;

    return { ...t, saldoAcumulado: runningBalance, valorReal: valor };
  });

  // INVERTIR: Para visualización, lo más nuevo que ingresaste aparecerá de PRIMERO (Arriba de la tabla)

  const displayTransactions = [...transactionsWithBalance].reverse();

  // Función Rápida Universal

  const handleFastEnter = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();

      if (!fastInput) return;

      setSyncStatus('syncing');

      const val = parseFloat(fastInput);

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

      await saveToDb(
        tipoOp,
        isAbono ? 0 : absVal,
        f,
        pesosCalc,
        isAbono ? absVal : 0,
        desc
      );

      setFastInput('');

      // Devolver foco automáticamente a la casilla de entrada rápida

      setTimeout(() => {
        if (fastInputRef.current) fastInputRef.current.focus();
      }, 10);
    }
  };

  const saveToDb = async (tipoOp, m, f, pesosCalc, valAbono, desc) => {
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
      monto: m,
      tasa: f,
      pesos: pesosCalc,
      valorAbono: valAbono,

      tableType: clientObj.tableType,
    };

    try {
      await addDoc(
        collection(db, 'users', SHARED_ACCOUNT_ID, 'transactions'),
        nueva
      );
    } catch (e) {
      alert('Error al guardar');
    }
  };

  const eliminar = async (id) => {
    if (window.confirm('¿Borrar registro? Se recalcularán los saldos.'))
      await deleteDoc(doc(db, 'users', SHARED_ACCOUNT_ID, 'transactions', id));
  };

  return (
    <div className="pb-20 bg-gray-50 min-h-screen">
      {/* Cabecera Tricolor Bandera de Venezuela */}

      <div className="bg-gradient-to-r from-yellow-400 via-blue-600 to-red-600 p-1 shadow sticky top-0 z-10">
        <div className="bg-white p-3">
          <div className="flex justify-between items-center mb-2">
            <div className="flex gap-2 items-center">
              <button onClick={onBack}>
                <Users className="text-blue-700 w-5 h-5" />
              </button>
              <h2 className="font-bold text-lg">{clientObj.name}</h2>
            </div>
          </div>

          <div className="flex justify-between bg-blue-50 p-3 rounded-lg">
            <span className="font-bold text-blue-800 text-sm">DEBE:</span>
            <span className="font-bold text-2xl text-blue-700">
              {formato(saldoTotal)}
            </span>
          </div>
        </div>
      </div>

      <div className="p-4 max-w-md mx-auto">
        {/* INPUT RÁPIDO UNIVERSAL */}

        <div className="bg-white p-4 rounded-xl shadow-lg border-2 border-indigo-100 mb-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-red-600 px-3 py-1 rounded-bl-lg shadow-md">
            <span className="text-[10px] font-bold text-white uppercase tracking-widest flex items-center gap-1">
              <Zap className="w-3 h-3 text-yellow-300 fill-current" /> MODO
              RÁPIDO
            </span>
          </div>

          <div className="flex gap-3 mb-4 mt-6">
            <div className="flex-1">
              <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">
                Fecha
              </label>

              <div className="flex items-center gap-2 bg-gray-50 border rounded-lg p-2">
                <Calendar className="w-4 h-4 text-indigo-400" />
                <input
                  type="date"
                  value={fechaManual}
                  onChange={(e) => setFechaManual(e.target.value)}
                  className="bg-transparent w-full outline-none font-bold text-gray-700 text-sm"
                />
              </div>
            </div>

            <div className="w-24">
              <label className="text-[10px] font-bold text-gray-400 uppercase block mb-1">
                {clientObj.tableType === 'percentage' ? '% (Desc)' : 'Tasa'}
              </label>

              <input
                type="number"
                value={factor}
                onChange={(e) => setFactor(e.target.value)}
                className="w-full p-2 bg-gray-50 border rounded-lg text-center font-bold text-xl text-indigo-700 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="relative">
            <input
              ref={fastInputRef}
              type="number"
              value={fastInput}
              onChange={(e) => setFastInput(e.target.value)}
              onKeyDown={handleFastEnter}
              placeholder="0"
              className="w-full p-4 text-3xl font-black text-center border-4 border-indigo-500 rounded-xl focus:ring-4 focus:ring-indigo-200 outline-none shadow-inner text-gray-800 placeholder:text-gray-200"
              autoFocus
            />

            <div className="mt-2 text-center text-[10px] text-gray-400 font-medium">
              Tip: Usa negativo (-) para abonos. Todo se ordena por Fecha.
            </div>
          </div>
        </div>

        {/* TABLA ESTILO EXCEL */}

        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs md:text-sm">
              <thead className="bg-gray-100 text-gray-600 font-bold uppercase border-b border-gray-300">
                <tr>
                  <th className="p-3 text-left">Fecha</th>

                  <th className="p-3 text-right text-gray-400">Divisa</th>

                  <th className="p-3 text-right">Pesos</th>

                  <th className="p-3 text-right bg-blue-100 text-blue-900 border-l border-blue-200">
                    Acumulado
                  </th>

                  <th className="p-3 w-6"></th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {displayTransactions.map((t, index) => (
                  <tr
                    key={t.id}
                    className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}
                  >
                    <td className="p-3 text-gray-600 font-medium whitespace-nowrap">
                      {t.fecha.split('/')[0]}/{t.fecha.split('/')[1]}
                      <span className="block text-[9px] text-gray-400 font-normal">
                        {t.descripcion}
                      </span>
                    </td>

                    <td className="p-3 text-right text-gray-500 font-mono text-[11px]">
                      {t.tipo === 'venta' ? formatoSimple(t.monto) : '-'}

                      {t.tipo === 'venta' && (
                        <span className="block text-[8px] text-gray-300">
                          {clientObj.tableType === 'percentage'
                            ? `-${t.tasa}%`
                            : `x${t.tasa}`}
                        </span>
                      )}
                    </td>

                    <td
                      className={`p-3 text-right font-bold ${
                        t.tipo === 'venta' ? 'text-gray-800' : 'text-green-600'
                      }`}
                    >
                      {formato(t.valorReal)}
                    </td>

                    <td className="p-3 text-right font-black text-blue-800 bg-blue-50/30 border-l border-blue-100">
                      {formato(t.saldoAcumulado)}
                    </td>

                    <td className="p-3 text-center">
                      <button
                        onClick={() => eliminar(t.id)}
                        className="text-gray-300 hover:text-red-400 p-1 mt-1 -mr-2"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
