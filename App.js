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
  const response = await fetch(NETWORK_CONFIG.rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  });
  const json = await response.json();
  if (json.error) {
    throw new Error(json.error.message || 'Błąd RPC');
  }
  return json.result;
}

async function fetchBogPricePln() {
  const response = await fetch(PRICE_API_URL);
  const data = await response.json();
  const pln = data?.bitcoin?.pln;
  if (typeof pln !== 'number') {
    throw new Error('Brak kursu PLN');
  }
  return pln;
}
export default function App() {
  const [activeAddress, setActiveAddress] = useState('');
  const [balanceBog, setBalanceBog] = useState('0.00');
  const [pricePln, setPricePln] = useState(null);
  const [txHistory, setTxHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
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
      const pln = await fetchBogPricePln();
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
      setBalanceBog(`${whole.toString()}.${frac.toString().padStart(2, '0')}`);
      return numeric;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    refreshPrice();
    if (activeAddress) {
      refreshBalance(activeAddress);
    }
  }, [activeAddress, refreshPrice, refreshBalance]);

  const handleCreateWallet = async () => {
    const nextAddr = generateRandomAddress();
    await AsyncStorage.setItem(STORAGE_KEY_ADDRESS, nextAddr);
    setActiveAddress(nextAddr);
    setTxHistory((prev) => [
      { id: `${Date.now()}`, type: 'CREATE', address: nextAddr },
      ...prev,
    ]);
  };
  const handleRecoverWallet = async () => {
    const trimmed = recoverInput.trim();
    if (!isValidAddress(trimmed)) {
      Alert.alert('Błąd', 'Podaj poprawny adres 0x (40 znaków hex).');
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEY_ADDRESS, trimmed);
    setActiveAddress(trimmed);
    setRecoverInput('');
    setRecoverModalVisible(false);
    await refreshBalance(trimmed);
  };

  const handleTopUp = async () => {
    if (!activeAddress) return;
    setLoading(true);
    try {
      const hash = await rpcCall('eth_sendTransaction', [
        {
          from: FAUCET_FROM,
          to: activeAddress,
          value: TOP_UP_VALUE_HEX,
        },
      ]);
      setTxHistory((prev) => [
        { id: `${Date.now()}`, type: 'TOP_UP', hash: hash || 'ok' },
        ...prev,
      ]);
      await refreshBalance(activeAddress);
    } catch (err) {
      Alert.alert('RPC', err.message || 'Nie udało się wysłać transakcji');
    } finally {
      setLoading(false);
    }
  };
  if (booting) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator color={COLORS.yellow} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{NETWORK_CONFIG.networkName}</Text>
        <View style={styles.card}>
          <Text style={styles.muted}>Adres aktywny</Text>
          <Text style={styles.mono}>{activeAddress || 'Brak portfela'}</Text>
          <Text style={styles.balance}>
            {balanceBog} {NETWORK_CONFIG.symbol}
          </Text>
          <Text style={styles.muted}>
            BTC ref: {formatPln(pricePln)} · {PRICE_SOURCE_URL}
          </Text>
        </View>
        <View style={styles.row}>
          <TouchableOpacity style={styles.btn} onPress={handleCreateWallet}>
            <Text style={styles.btnText}>Nowy</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => setRecoverModalVisible(true)}
          >
            <Text style={styles.btnText}>Przywróć</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btn}
            onPress={handleTopUp}
            disabled={loading || !activeAddress}
          >
            <Text style={styles.btnText}>{loading ? '...' : 'Doładuj'}</Text>
          </TouchableOpacity>
        </View>

        {txHistory.map((item) => (
          <View key={item.id} style={styles.txItem}>
            <Text style={styles.mono}>
              {item.type}: {item.hash || item.address}
            </Text>
          </View>
        ))}
      </ScrollView>

      <Modal visible={recoverModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              value={recoverInput}
              onChangeText={setRecoverInput}
              placeholder="0x..."
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <TouchableOpacity style={styles.btn} onPress={handleRecoverWallet}>
              <Text style={styles.btnText}>Zapisz adres</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12 },
  title: { color: COLORS.yellow, fontSize: 22, fontWeight: '700' },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  balance: { color: COLORS.yellow, fontSize: 28, fontWeight: '700' },
  muted: { color: COLORS.textMuted, fontSize: 12 },
  mono: { color: '#FFFFFF', fontSize: 12 },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    backgroundColor: COLORS.yellowSoft,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
  },
  btnText: { color: COLORS.yellow, fontWeight: '700' },
  txItem: { backgroundColor: COLORS.card, padding: 10, borderRadius: 8 },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  input: {
    color: '#FFFFFF',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
});
