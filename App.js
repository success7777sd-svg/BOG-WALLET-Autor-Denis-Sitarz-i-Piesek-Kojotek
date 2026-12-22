import React, { useState, useEffect, useCallback } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const NETWORK_CONFIG = {
  networkName: 'Denis Sitarz',
  symbol: 'BÓG',
  rpcUrl: 'https://ethereum-638g.onrender.com',
  chainId: 1337,
};

const PRICE_SOURCE_URL = 'https://www.coingecko.com/pl/waluty/bitcoin';
const PRICE_API_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=pln';

const FAUCET_FROM = '0x71562b71999873db5b286df957af199ec94617f7';
const TOP_UP_VALUE_HEX = '0x56bc75e2d63100000';
const STORAGE_KEY_ADDRESS = '@bog_wallet_active_address';

const COLORS = {
  bg: '#050505',
  card: '#0E0E0E',
  yellow: '#FFE600',
  yellowSoft: 'rgba(255, 230, 0, 0.16)',
  textMuted: '#B8B28A',
  border: '#FFE600',
};

function isValidAddress(addr) {
  return /^0x[a-fA-F0-9]{40}$/.test((addr || '').trim());
}

function generateRandomAddress() {
  const chars = '0123456789abcdef';
  let out = '0x';
  for (let i = 0; i < 40; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatPln(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—';
  return `${value.toLocaleString('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} PLN`;
}

async function rpcCall(method, params = []) {
  const res = await fetch(NETWORK_CONFIG.rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method,
      params,
      id: 1,
    }),
  });
  const json = await res.json();
  if (json.error) {
    throw new Error(json.error.message || 'Błąd RPC');
  }
  return json.result;
}

async function fetchBógPricePln() {
  const res = await fetch(PRICE_API_URL);
  if (!res.ok) {
    throw new Error('Błąd pobierania ceny');
  }
  const data = await res.json();
  const pln = Number(data?.bitcoin?.pln);
  if (!Number.isFinite(pln) || pln <= 0) {
    throw new Error('Brak poprawnej ceny PLN');
  }
  return pln;
}

export default function App() {
  const [activeAddress, setActiveAddress] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('Portfel'); // Portfel | Tokeny | Historia | Ustawienia
  const [balanceNum, setBalanceNum] = useState(0);
  const [balanceBóg, setBalanceBóg] = useState('0.00');
  const [pricePln, setPricePln] = useState(null);
  const [loadingTopUp, setLoadingTopUp] = useState(false);
  const [txHistory, setTxHistory] = useState([]);
  const [recoverModalVisible, setRecoverModalVisible] = useState(false);
  const [recoverInput, setRecoverInput] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY_ADDRESS);
        if (saved && isValidAddress(saved)) {
          setActiveAddress(saved);
        }
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const refreshPrice = useCallback(async () => {
    try {
      const pln = await fetchBógPricePln();
      setPricePln(pln);
    } catch {
      // Zachowaj ostatnią pobraną cenę PLN
    }
  }, []);

  const refreshBalance = useCallback(async (addr) => {
    if (!addr || !isValidAddress(addr)) return;
    try {
      const hexBal = await rpcCall('eth_getBalance', [addr, 'latest']);
      const wei = BigInt(hexBal || '0x0');
      const whole = wei / 1000000000000000000n;
      const frac = ((wei % 1000000000000000000n) * 100n) / 1000000000000000000n;
      const numeric = Number(whole) + Number(frac) / 100;
      setBalanceNum(numeric);
      setBalanceBóg(`${whole.toString()}.${frac.toString().padStart(2, '0')}`);
    } catch {
      // Zachowaj ostatnie saldo przy chwilowym błędzie sieci
    }
  }, []);

  useEffect(() => {
    refreshPrice();
    const timer = setInterval(refreshPrice, 30000);
    return () => clearInterval(timer);
  }, [refreshPrice]);

  useEffect(() => {
    if (activeAddress) {
      refreshBalance(activeAddress);
    }
  }, [activeAddress, refreshBalance]);

  const saveWalletAddress = async (addr) => {
    const normalized = addr.trim();
    if (!isValidAddress(normalized)) {
      Alert.alert('Błąd', 'Podaj prawidłowy adres 0x (40 znaków hex).');
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEY_ADDRESS, normalized);
    setActiveAddress(normalized);
    setTxHistory([]);
    setTab('Portfel');
  };

  const handleCreateWallet = async () => {
    const fresh = generateRandomAddress();
    await saveWalletAddress(fresh);
  };

  const handleRecoverWallet = async () => {
    await saveWalletAddress(recoverInput);
    setRecoverInput('');
    setRecoverModalVisible(false);
  };

  const handleTopUp = async () => {
    if (!activeAddress || loadingTopUp) return;
    setLoadingTopUp(true);
    try {
      const txHash = await rpcCall('eth_sendTransaction', [
        {
          from: FAUCET_FROM,
          to: activeAddress,
          value: TOP_UP_VALUE_HEX,
        },
      ]);
      setTxHistory((prev) => [
        {
          id: `${Date.now()}`,
          type: 'DOŁADUJ',
          to: activeAddress,
          hash: String(txHash || 'OK'),
          time: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      await refreshBalance(activeAddress);
      Alert.alert('Doładowano', `Transakcja wysłana:\n${String(txHash)}`);
    } catch (err) {
      Alert.alert('Błąd DOŁADUJ', err?.message || 'Nie udało się wykonać żądania.');
    } finally {
      setLoadingTopUp(false);
    }
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator color={COLORS.yellow} size="large" />
      </SafeAreaView>
    );
  }

  if (!activeAddress) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.splashContent}>
          <View style={styles.logoBox}>
            <Text style={styles.logoSub}>Denis Sitarz</Text>
            <Text style={styles.logoMain}>BÓG</Text>
            <Text style={styles.logoWallet}>WALLET</Text>
            <Text style={styles.logoFooter}>Piesek Kojotek</Text>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateWallet}>
            <Text style={styles.primaryBtnText}>NOWY PORTFEL</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => setRecoverModalVisible(true)}
          >
            <Text style={styles.secondaryBtnText}>ODZYSKAJ PORTFEL</Text>
          </TouchableOpacity>
        </View>

        <Modal visible={recoverModalVisible} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>ODZYSKAJ PORTFEL</Text>
              <TextInput
                style={styles.input}
                placeholder="0x..."
                placeholderTextColor="#777"
                value={recoverInput}
                onChangeText={setRecoverInput}
                autoCapitalize="none"
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={handleRecoverWallet}>
                <Text style={styles.primaryBtnText}>ZATWIERDŹ ADRES</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => setRecoverModalVisible(false)}
              >
                <Text style={styles.secondaryBtnText}>ANULUJ</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  const totalPln = pricePln !== null ? balanceNum * pricePln : null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topHeader}>
        <Text style={styles.headerTitle}>Denis Sitarz</Text>
        <Text style={styles.headerBadge}>BÓG • Chain ID {NETWORK_CONFIG.chainId}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody}>
        {tab === 'Portfel' && (
          <>
            <View style={styles.balanceCard}>
              <Text style={styles.mutedLabel}>AKTYWNY ADRES PORTFELA</Text>
              <Text style={styles.addressText} numberOfLines={1}>
                {activeAddress}
              </Text>

              <Text style={styles.balanceBig}>{formatPln(totalPln)}</Text>
              <Text style={styles.balanceBógLine}>{balanceBóg} BÓG</Text>
              <Text style={styles.mutedSub}>Cena BÓG: {formatPln(pricePln)}</Text>
            </View>

            <View style={styles.actionsGrid}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => Alert.alert('Wyślij', 'Moduł wysyłki BÓG')}
              >
                <Text style={styles.actionText}>Wyślij</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => Alert.alert('Adres odbioru', activeAddress)}
              >
                <Text style={styles.actionText}>Odbierz</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => Alert.alert('Wymień', 'Moduł wymiany')}
              >
                <Text style={styles.actionText}>Wymień</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnHighlight]}
                onPress={handleTopUp}
                disabled={loadingTopUp}
              >
                {loadingTopUp ? (
                  <ActivityIndicator color={COLORS.bg} />
                ) : (
                  <Text style={styles.actionTextDark}>DOŁADUJ</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => Alert.alert('Stwórz token', 'Moduł tworzenia tokena')}
              >
                <Text style={styles.actionText}>Stwórz token</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.nativeCard}>
              <Text style={styles.sectionTitle}>TWÓJ NATYWNY TOKEN</Text>
              <View style={styles.nativeRow}>
                <View style={styles.tokenCoin}>
                  <Text style={styles.tokenCoinText}>BÓG</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tokenName}>BÓG</Text>
                  <Text style={styles.mutedSub}>Cena: {formatPln(pricePln)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.tokenAmount}>{balanceBóg} BÓG</Text>
                  <Text style={styles.mutedSub}>{formatPln(totalPln)}</Text>
                </View>
              </View>
            </View>
          </>
        )}

        {tab === 'Tokeny' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>TOKENY</Text>
            <Text style={styles.tokenName}>BÓG — {balanceBóg}</Text>
            <Text style={styles.mutedSub}>Cena BÓG: {formatPln(pricePln)}</Text>
          </View>
        )}

        {tab === 'Historia' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>HISTORIA</Text>
            {txHistory.length === 0 ? (
              <Text style={styles.mutedSub}>Brak zapisanych transakcji w tej sesji.</Text>
            ) : (
              txHistory.map((item) => (
                <View key={item.id} style={styles.txRow}>
                  <Text style={styles.tokenName}>
                    {item.type} • {item.time}
                  </Text>
                  <Text style={styles.mutedSub} numberOfLines={1}>
                    Do: {item.to}
                  </Text>
                  <Text style={styles.mutedSub} numberOfLines={1}>
                    Hash: {item.hash}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {tab === 'Ustawienia' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>STAŁA KONFIGURACJA SIECI</Text>
            <Text style={styles.configLine}>Nazwa: {NETWORK_CONFIG.networkName}</Text>
            <Text style={styles.configLine}>Symbol: {NETWORK_CONFIG.symbol}</Text>
            <Text style={styles.configLine}>RPC: {NETWORK_CONFIG.rpcUrl}</Text>
            <Text style={styles.configLine}>Chain ID: {NETWORK_CONFIG.chainId}</Text>
            <Text style={styles.mutedSub}>Źródło cen: {PRICE_SOURCE_URL}</Text>

            <TouchableOpacity
              style={[styles.secondaryBtn, { marginTop: 18 }]}
              onPress={async () => {
                await AsyncStorage.removeItem(STORAGE_KEY_ADDRESS);
                setActiveAddress(null);
              }}
            >
              <Text style={styles.secondaryBtnText}>WYLOGUJ / ZMIEŃ PORTFEL</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomNav}>
        {['Portfel', 'Tokeny', 'Historia', 'Ustawienia'].map((item) => {
          const active = tab === item;
          return (
            <TouchableOpacity key={item} onPress={() => setTab(item)} style={styles.navItem}>
              <Text style={[styles.navText, active && styles.navTextActive]}>{item}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centered: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center' },
  splashContent: { flex: 1, justifyContent: 'center', padding: 24 },
  logoBox: {
    alignItems: 'center',
    paddingVertical: 32,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    backgroundColor: COLORS.yellowSoft,
  },
  logoSub: { color: COLORS.yellow, fontSize: 22, fontWeight: '700' },
  logoMain: { color: COLORS.yellow, fontSize: 54, fontWeight: '900', letterSpacing: 2 },
  logoWallet: { color: COLORS.yellow, fontSize: 30, fontWeight: '800' },
  logoFooter: { color: COLORS.yellow, fontSize: 18, fontWeight: '700', marginTop: 6 },
  primaryBtn: {
    backgroundColor: COLORS.yellow,
    paddingVertical: 16,
    borderRadius: 999,
    alignItems: 'center',
    marginBottom: 14,
  },
  primaryBtnText: { color: COLORS.bg, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  secondaryBtn: {
    borderWidth: 2,
    borderColor: COLORS.yellow,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.yellow, fontWeight: '800', fontSize: 15, letterSpacing: 1 },
  topHeader: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#222',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { color: COLORS.yellow, fontSize: 18, fontWeight: '800' },
  headerBadge: { color: COLORS.textMuted, fontSize: 12 },
  scrollBody: { padding: 16, gap: 16 },
  balanceCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.yellow,
    borderRadius: 18,
    padding: 18,
  },
  mutedLabel: { color: COLORS.textMuted, fontSize: 11, letterSpacing: 1 },
  addressText: { color: COLORS.yellow, fontSize: 13, marginTop: 4, marginBottom: 14 },
  balanceBig: { color: COLORS.yellow, fontSize: 34, fontWeight: '900' },
  balanceBógLine: { color: '#FFF', fontSize: 18, fontWeight: '800', marginTop: 4 },
  mutedSub: { color: COLORS.textMuted, fontSize: 13, marginTop: 4 },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionBtn: {
    width: '48%',
    borderWidth: 1.5,
    borderColor: COLORS.yellow,
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: COLORS.card,
  },
  actionBtnHighlight: { backgroundColor: COLORS.yellow },
  actionText: { color: COLORS.yellow, fontWeight: '700' },
  actionTextDark: { color: COLORS.bg, fontWeight: '900' },
  nativeCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.yellow,
    borderRadius: 18,
    padding: 16,
  },
  sectionTitle: { color: COLORS.yellow, fontSize: 13, fontWeight: '800', marginBottom: 10 },
  nativeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tokenCoin: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.yellowSoft,
    borderWidth: 1.5,
    borderColor: COLORS.yellow,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tokenCoinText: { color: COLORS.yellow, fontWeight: '900', fontSize: 13 },
  tokenName: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  tokenAmount: { color: COLORS.yellow, fontWeight: '800', fontSize: 15 },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.yellow,
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  configLine: { color: COLORS.yellow, fontSize: 14 },
  txRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#222' },
  bottomNav: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#222',
    backgroundColor: COLORS.bg,
    paddingVertical: 10,
  },
  navItem: { flex: 1, alignItems: 'center' },
  navText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  navTextActive: { color: COLORS.yellow, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.yellow,
    borderRadius: 18,
    padding: 20,
  },
  modalTitle: { color: COLORS.yellow, fontSize: 18, fontWeight: '900', marginBottom: 14 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.yellow,
    borderRadius: 12,
    padding: 12,
    color: '#FFF',
    marginBottom: 14,
  },
});
