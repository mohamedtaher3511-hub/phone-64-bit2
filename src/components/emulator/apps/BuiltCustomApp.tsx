import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Fingerprint,
  Flame,
  Footprints,
  MapPin,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { AndroidProjectConfig, HardwareState } from '../../../types/android';

interface BuiltCustomAppProps {
  config: AndroidProjectConfig;
  hardware: HardwareState;
  shakeNonce: number;
  onLog: (level: 'I' | 'D' | 'W' | 'E', tag: string, msg: string) => void;
  onDispatchNotification: (title: string, body: string) => void;
}

export const BuiltCustomApp: React.FC<BuiltCustomAppProps> = ({
  config,
  hardware,
  shakeNonce,
  onLog,
  onDispatchNotification,
}) => {
  const [activeTab, setActiveTab] = useState<'main' | 'second' | 'profile'>('main');
  const [biometricUnlocked, setBiometricUnlocked] = useState(!config.enableBiometricPrompt);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Commerce state
  const [searchTerm, setSearchTerm] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({ 'p-1': 1 });

  // Fitness state
  const [steps, setSteps] = useState(6420);
  const [workouts, setWorkouts] = useState([
    { id: 'w1', title: 'Morning Run', duration: '32 min', kcal: 290 },
    { id: 'w2', title: 'Core Mobility', duration: '18 min', kcal: 115 },
  ]);

  // Finance state
  const [balance, setBalance] = useState(4850.5);
  const [transactions, setTransactions] = useState([
    { id: 't1', label: 'Cloud Hosting', amount: -42.0, time: 'Today' },
    { id: 't2', label: 'Client Retainer', amount: 1250.0, time: 'Yesterday' },
    { id: 't3', label: 'Espresso Bar', amount: -6.5, time: 'Yesterday' },
  ]);

  // Tasks state
  const [tasks, setTasks] = useState([
    { id: 'k1', text: 'Verify Jetpack Compose Navigation', done: true },
    { id: 'k2', text: 'Push repository to GitHub Actions', done: false },
    { id: 'k3', text: 'Test offline mode & GPS permissions', done: false },
  ]);
  const [newTaskText, setNewTaskText] = useState('');

  useEffect(() => {
    setBiometricUnlocked(!config.enableBiometricPrompt);
  }, [config.enableBiometricPrompt, config.template]);

  // React to emulator "Shake Device" sensor event
  useEffect(() => {
    if (shakeNonce === 0) return;
    if (config.template === 'fitness') {
      setSteps((s) => s + 125);
      showToast('Accelerometer step burst +125');
      onLog('D', 'SensorEventListener', 'Step impulse detected from emulator shake (+125 steps)');
    } else {
      showToast('Shake gesture received');
      onLog('D', 'SensorEventListener', `onSensorChanged: shake detected in ${config.appName}`);
    }
  }, [shakeNonce]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2200);
  };

  const isOffline =
    hardware.airplaneMode || (!hardware.wifiEnabled && hardware.cellularType === 'Offline');
  const isDark = hardware.darkMode;
  const surfaceBg = isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900';
  const cardBg = isDark
    ? 'bg-slate-900 border-slate-800'
    : 'bg-white border-slate-200';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const products = [
    { id: 'p-1', name: 'Studio Headphones', category: 'Audio', price: 189 },
    { id: 'p-2', name: 'Mechanical Keycap Set', category: 'Desk', price: 64 },
    { id: 'p-3', name: 'USB-C GaN Charger 65W', category: 'Power', price: 48 },
    { id: 'p-4', name: 'Aluminum Phone Stand', category: 'Desk', price: 32 },
  ].filter((p) => p.name.toLowerCase().includes(searchTerm.toLowerCase()));

  const cartCount = Object.values(cart).reduce((acc, qty) => acc + qty, 0);
  const cartTotal = products.reduce((sum, p) => sum + (cart[p.id] || 0) * p.price, 0);

  if (!biometricUnlocked) {
    return (
      <div
        dir="ltr"
        className={`flex-1 flex flex-col items-center justify-center p-6 text-center ${surfaceBg}`}
      >
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center text-white mb-4 shadow-lg"
          style={{ backgroundColor: config.primaryColor }}
        >
          <Fingerprint className="w-8 h-8" />
        </div>
        <h2 className="text-base font-bold">{config.appName}</h2>
        <p className={`text-xs mt-1 mb-6 max-w-[220px] ${mutedText}`}>
          BiometricPrompt requires fingerprint verification before opening {config.packageName}
        </p>
        <button
          type="button"
          onClick={() => {
            setBiometricUnlocked(true);
            onLog('I', 'BiometricPrompt', `Authentication succeeded for ${config.packageName}`);
          }}
          className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer transition-transform active:scale-95"
          style={{ backgroundColor: config.primaryColor }}
        >
          Verify Fingerprint
        </button>
      </div>
    );
  }

  return (
    <div dir="ltr" className={`relative flex-1 flex flex-col overflow-hidden ${surfaceBg}`}>
      {/* Material 3 Top App Bar */}
      <div
        className="px-4 py-3 text-white flex items-center justify-between shrink-0"
        style={{ backgroundColor: config.primaryColor }}
      >
        <div className="min-w-0">
          <div className="text-sm font-bold truncate">{config.appName}</div>
          <div className="text-[10px] opacity-85 truncate font-mono">
            v{config.versionName} · API {config.targetSdk}
          </div>
        </div>
        {config.template === 'commerce' && (
          <button
            type="button"
            onClick={() => setActiveTab('second')}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/20 text-xs font-medium cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span className="tabular-nums">{cartCount}</span>
          </button>
        )}
      </div>

      {/* Offline Banner when Airplane Mode or No Connectivity */}
      {isOffline && config.permissions.includes('android.permission.INTERNET') && (
        <div className="px-3 py-1.5 bg-amber-500/15 text-amber-500 text-[11px] flex items-center gap-2 border-b border-amber-500/20 shrink-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline mode — local Room cache active</span>
        </div>
      )}

      {/* Main Scrollable Body */}
      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-3">
        {activeTab === 'profile' ? (
          <div className="space-y-3">
            <div className={`p-3.5 rounded-2xl border ${cardBg}`}>
              <div className="text-xs font-semibold mb-2">Runtime Environment</div>
              <div className={`space-y-1.5 text-[11px] ${mutedText}`}>
                <div className="flex justify-between">
                  <span>Package ID</span>
                  <span className="font-mono text-current">{config.packageName}</span>
                </div>
                <div className="flex justify-between">
                  <span>GPS Provider</span>
                  <span className="tabular-nums text-current">
                    {hardware.locationEnabled
                      ? `${hardware.gpsLat.toFixed(2)}, ${hardware.gpsLng.toFixed(2)}`
                      : 'Disabled'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Accelerometer</span>
                  <span className="font-mono tabular-nums text-current">
                    {hardware.accelX.toFixed(1)}, {hardware.accelY.toFixed(1)}, {hardware.accelZ.toFixed(1)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Permissions</span>
                  <span className="tabular-nums text-current">{config.permissions.length} granted</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onDispatchNotification(
                  config.appName,
                  `Background sync finished in ${hardware.gpsCity}`
                );
                showToast('Notification dispatched to shade');
              }}
              className="w-full py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: config.primaryColor }}
            >
              Trigger Local Notification
            </button>
          </div>
        ) : config.template === 'commerce' ? (
          activeTab === 'main' ? (
            <>
              <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${cardBg}`}>
                <Search className={`w-3.5 h-3.5 ${mutedText}`} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search catalog..."
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
              </div>

              {hardware.locationEnabled && (
                <div className={`flex items-center gap-1.5 text-[11px] ${mutedText}`}>
                  <MapPin className="w-3.5 h-3.5" style={{ color: config.primaryColor }} />
                  <span>Delivering to {hardware.gpsCity}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5">
                {products.map((product) => (
                  <div
                    key={product.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${cardBg}`}
                  >
                    <div className="min-w-0">
                      <div className={`text-[10px] ${mutedText}`}>{product.category}</div>
                      <div className="text-xs font-semibold truncate">{product.name}</div>
                      <div className="text-xs font-bold tabular-nums mt-0.5" style={{ color: config.primaryColor }}>
                        ${product.price}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCart((c) => ({ ...c, [product.id]: (c[product.id] || 0) + 1 }));
                        showToast(`Added ${product.name}`);
                        onLog('I', 'CartViewModel', `addItem(${product.id})`);
                      }}
                      className="px-3 py-1.5 rounded-xl text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                      style={{ backgroundColor: config.primaryColor }}
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="text-xs font-semibold">Shopping Cart ({cartCount})</div>
              {Object.entries(cart).filter(([, qty]) => qty > 0).length === 0 ? (
                <div className={`text-xs text-center py-8 ${mutedText}`}>Cart is empty</div>
              ) : (
                Object.entries(cart)
                  .filter(([, qty]) => qty > 0)
                  .map(([id, qty]) => {
                    const prod = products.find((p) => p.id === id) || {
                      id,
                      name: 'Studio Headphones',
                      price: 189,
                    };
                    return (
                      <div
                        key={id}
                        className={`p-3 rounded-2xl border flex items-center justify-between ${cardBg}`}
                      >
                        <div>
                          <div className="text-xs font-semibold">{prod.name}</div>
                          <div className={`text-[11px] tabular-nums ${mutedText}`}>
                            ${prod.price} × {qty}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) - 1) }))
                          }
                          className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
              )}
              <div className={`p-3 rounded-2xl border flex items-center justify-between ${cardBg}`}>
                <span className="text-xs font-medium">Total</span>
                <span className="text-sm font-bold tabular-nums">${cartTotal}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (isOffline) {
                    showToast('Cannot checkout while offline');
                    onLog('W', 'CheckoutRepository', 'Network unavailable for POST /orders');
                    return;
                  }
                  setCart({});
                  onDispatchNotification(config.appName, `Order confirmed for $${cartTotal}`);
                  showToast('Order placed');
                  onLog('I', 'CheckoutRepository', `Order submitted total=$${cartTotal}`);
                }}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: config.primaryColor }}
              >
                Place Order
              </button>
            </div>
          )
        ) : config.template === 'fitness' ? (
          activeTab === 'main' ? (
            <>
              <div className={`p-4 rounded-2xl border ${cardBg}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className={`text-[11px] ${mutedText}`}>Daily Steps</div>
                    <div className="text-2xl font-bold tabular-nums mt-0.5">
                      {steps.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-emerald-500 mt-0.5 tabular-nums">
                      Goal: 10,000 · {Math.min(100, Math.round((steps / 10000) * 100))}%
                    </div>
                  </div>
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center text-white"
                    style={{ backgroundColor: config.primaryColor }}
                  >
                    <Footprints className="w-6 h-6" />
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 mt-3 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, (steps / 10000) * 100)}%`,
                      backgroundColor: config.primaryColor,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSteps((s) => s + 500);
                    onLog('I', 'StepCounter', 'Manual step increment +500');
                  }}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${cardBg}`}
                >
                  <Activity className="w-4 h-4 mb-1" style={{ color: config.primaryColor }} />
                  <div className="text-xs font-semibold">+500 Steps</div>
                  <div className={`text-[10px] ${mutedText}`}>Or Shake Device</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkouts((w) => [
                      { id: `w-${Date.now()}`, title: 'HIIT Session', duration: '20 min', kcal: 210 },
                      ...w,
                    ]);
                    showToast('Workout logged');
                  }}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${cardBg}`}
                >
                  <Flame className="w-4 h-4 mb-1 text-amber-500" />
                  <div className="text-xs font-semibold">Log Workout</div>
                  <div className={`text-[10px] ${mutedText}`}>+210 kcal</div>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-semibold">Activity History</div>
              {workouts.map((w) => (
                <div key={w.id} className={`p-3 rounded-2xl border flex justify-between ${cardBg}`}>
                  <div>
                    <div className="text-xs font-semibold">{w.title}</div>
                    <div className={`text-[11px] ${mutedText}`}>{w.duration}</div>
                  </div>
                  <div className="text-xs font-bold tabular-nums" style={{ color: config.primaryColor }}>
                    {w.kcal} kcal
                  </div>
                </div>
              ))}
            </div>
          )
        ) : config.template === 'finance' ? (
          <>
            <div
              className="p-4 rounded-2xl text-white shadow-sm"
              style={{ backgroundColor: config.primaryColor }}
            >
              <div className="text-[11px] opacity-85 flex items-center justify-between">
                <span>Available Balance</span>
                <Wallet className="w-4 h-4" />
              </div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                ${balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </div>
              <div className="flex gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (isOffline) {
                      showToast('Network required for transfer');
                      return;
                    }
                    setBalance((b) => Math.max(0, b - 120));
                    setTransactions((t) => [
                      { id: `t-${Date.now()}`, label: 'Instant Transfer', amount: -120, time: 'Now' },
                      ...t,
                    ]);
                    showToast('Sent $120.00');
                    onLog('I', 'WalletService', 'Transfer completed amount=-120.00');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Send $120
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBalance((b) => b + 250);
                    setTransactions((t) => [
                      { id: `t-${Date.now()}`, label: 'Top Up', amount: 250, time: 'Now' },
                      ...t,
                    ]);
                    showToast('Added $250.00');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Deposit
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold">Recent Transactions</div>
              {transactions.map((tx) => (
                <div
                  key={tx.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between ${cardBg}`}
                >
                  <div>
                    <div className="text-xs font-semibold">{tx.label}</div>
                    <div className={`text-[10px] ${mutedText}`}>{tx.time}</div>
                  </div>
                  <div
                    className={`text-xs font-bold tabular-nums ${
                      tx.amount >= 0 ? 'text-emerald-500' : ''
                    }`}
                  >
                    {tx.amount >= 0 ? `+$${tx.amount.toFixed(2)}` : `-$${Math.abs(tx.amount).toFixed(2)}`}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          /* Tasks template */
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTaskText.trim()) return;
                setTasks((t) => [
                  { id: `k-${Date.now()}`, text: newTaskText.trim(), done: false },
                  ...t,
                ]);
                onLog('I', 'TaskDao', `Inserted task "${newTaskText.trim()}"`);
                setNewTaskText('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newTaskText}
                onChange={(e) => setNewTaskText(e.target.value)}
                placeholder="New task..."
                className={`flex-1 px-3 py-2 rounded-xl border text-xs focus:outline-none ${cardBg}`}
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: config.primaryColor }}
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            <div className="space-y-2">
              {tasks.map((task) => (
                <div
                  key={task.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${cardBg}`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setTasks((list) =>
                        list.map((item) =>
                          item.id === task.id ? { ...item, done: !item.done } : item
                        )
                      )
                    }
                    className="flex items-center gap-2.5 flex-1 text-left cursor-pointer"
                  >
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        task.done ? 'border-transparent text-white' : 'border-slate-400'
                      }`}
                      style={task.done ? { backgroundColor: config.primaryColor } : undefined}
                    >
                      {task.done && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <span
                      className={`text-xs ${
                        task.done ? `line-through ${mutedText}` : 'font-medium'
                      }`}
                    >
                      {task.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTasks((list) => list.filter((i) => i.id !== task.id))}
                    className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Material 3 Toast / Snackbar */}
      {toastMsg && (
        <div className="absolute bottom-14 left-3 right-3 px-3 py-2 rounded-xl bg-slate-900 text-white text-[11px] shadow-lg text-center z-20">
          {toastMsg}
        </div>
      )}

      {/* Material 3 Bottom Navigation Bar */}
      {config.enableNavigationBar && (
        <div
          className={`grid grid-cols-3 border-t py-1.5 px-2 shrink-0 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {[
            { id: 'main', label: 'Home' },
            {
              id: 'second',
              label:
                config.template === 'commerce'
                  ? 'Cart'
                  : config.template === 'fitness'
                  ? 'History'
                  : 'Activity',
            },
            { id: 'profile', label: 'Device' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'main' | 'second' | 'profile')}
                className="flex flex-col items-center py-1 rounded-xl cursor-pointer transition-colors"
                style={active ? { color: config.primaryColor } : undefined}
              >
                <span className={`text-[11px] ${active ? 'font-bold' : mutedText}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
