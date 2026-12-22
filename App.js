import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Image,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Alert,
  Share,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let ImagePickerModule = null;
try {
  // Opcjonalne ładowanie w środowiskach Expo Snack bez twardego błędu
  ImagePickerModule = require('expo-image-picker');
} catch {
  ImagePickerModule = null;
}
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

const STORAGE_KEYS = {
  address: '@bog_wallet_active_address',
  tokens: '@bog_wallet_custom_tokens_v1',
  txs: '@bog_wallet_tx_history_v1',
};
const COLORS = {
  bg: '#050505',
  card: '#0E0E0E',
  cardAlt: '#151515',
  yellow: '#FFE600',
  yellowSoft: 'rgba(255, 230, 0, 0.16)',
  textMuted: '#B8B28A',
  border: '#FFE600',
  ok: '#38D996',
  danger: '#FF6B6B',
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

function parsePositiveNumber(raw) {
  const normalized = String(raw || '').replace(',', '.').trim();
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? num : null;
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
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method,
      params,
    }),
  });
  const json = await response.json();
  if (json.error) {
    throw new Error(json.error.message || 'Błąd RPC');
  }
  return json.result;
}

async function fetchBtcPricePln() {
  const response = await fetch(PRICE_API_URL);
  const data = await response.json();
  const pln = data?.bitcoin?.pln;
  if (typeof pln !== 'number') {
    throw new Error('Brak kursu PLN');
  }
  return pln;
}
export default function App() {
  const [activeTab, setActiveTab] = useState('wallet'); // wallet | tokens | create | tx
  const [activeAddress, setActiveAddress] = useState('');
  const [balanceBog, setBalanceBog] = useState('0.00');
  const [pricePln, setPricePln] = useState(null);
  const [tokens, setTokens] = useState([]);
  const [txHistory, setTxHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [tokenName, setTokenName] = useState('');
  const [tokenSymbol, setTokenSymbol] = useState('');
  const [tokenPrice, setTokenPrice] = useState('1.00');
  const [tokenSupply, setTokenSupply] = useState('1000');
  const [tokenLogoUri, setTokenLogoUri] = useState('');

  const [recoverModalVisible, setRecoverModalVisible] = useState(false);
  const [recoverInput, setRecoverInput] = useState('');

  const [receiveModalVisible, setReceiveModalVisible] = useState(false);

  const [sendModalVisible, setSendModalVisible] = useState(false);
  const [sendAssetId, setSendAssetId] = useState('NATIVE');
  const [sendTo, setSendTo] = useState('');
  const [sendAmount, setSendAmount] = useState('');
  const appendTx = useCallback(async (entry) => {
    setTxHistory((prev) => {
      const next = [entry, ...prev].slice(0, 50);
      AsyncStorage.setItem(STORAGE_KEYS.txs, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [savedAddr, savedTokens, savedTxs] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.address),
          AsyncStorage.getItem(STORAGE_KEYS.tokens),
          AsyncStorage.getItem(STORAGE_KEYS.txs),
        ]);
        if (savedAddr && isValidAddress(savedAddr)) setActiveAddress(savedAddr);
        if (savedTokens) setTokens(JSON.parse(savedTokens));
        if (savedTxs) setTxHistory(JSON.parse(savedTxs));
      } catch {
        // Ignoruj uszkodzony wpis lokalny
      } finally {
        setBooting(false);
      }
    })();
  }, []);
  const refreshPrice = useCallback(async () => {
    try {
      const pln = await fetchBtcPricePln();
      setPricePln(pln);
    } catch {
      // Zachowaj ostatnią cenę
    }
  }, []);

  const refreshBalance = useCallback(async (addr) => {
    if (!addr || !isValidAddress(addr)) return;
    try {
      const hexBal = await rpcCall('eth_getBalance', [addr, 'latest']);
      const wei = BigInt(hexBal || '0x0');
      const whole = wei / 1000000000000000000n;
      const frac = ((wei % 1000000000000000000n) * 100n) / 1000000000000000000n;
      setBalanceBog(`${whole.toString()}.${frac.toString().padStart(2, '0')}`);
    } catch {
      // Zachowaj bieżące saldo przy braku połączenia RPC
    }
  }, []);

  useEffect(() => {
    refreshPrice();
    if (activeAddress) refreshBalance(activeAddress);
  }, [activeAddress, refreshPrice, refreshBalance]);
  const handleCreateWallet = async () => {
    const nextAddr = generateRandomAddress();
    await AsyncStorage.setItem(STORAGE_KEYS.address, nextAddr);
    setActiveAddress(nextAddr);
    await appendTx({
      id: `${Date.now()}`,
      type: 'CREATE_WALLET',
      summary: `Nowy adres: ${nextAddr}`,
    });
  };

  const handleRecoverWallet = async () => {
    const trimmed = recoverInput.trim();
    if (!isValidAddress(trimmed)) {
      Alert.alert('Błąd', 'Podaj poprawny adres 0x (40 znaków hex).');
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEYS.address, trimmed);
    setActiveAddress(trimmed);
    setRecoverInput('');
    setRecoverModalVisible(false);
    await refreshBalance(trimmed);
  };

  const handleTopUp = async () => {
    if (!activeAddress) {
      Alert.alert('Brak adresu', 'Najpierw utwórz lub przywróć portfel.');
      return;
    }
    setLoading(true);
    try {
      const hash = await rpcCall('eth_sendTransaction', [
        { from: FAUCET_FROM, to: activeAddress, value: TOP_UP_VALUE_HEX },
      ]);
      await appendTx({
        id: `${Date.now()}`,
        type: 'TOP_UP',
        summary: `Doładowanie ${NETWORK_CONFIG.symbol} (${hash || 'ok'})`,
      });
      await refreshBalance(activeAddress);
    } catch (err) {
      Alert.alert('RPC', err.message || 'Nie udało się doładować portfela.');
    } finally {
      setLoading(false);
    }
  };
  const handlePickLogo = async () => {
    if (!ImagePickerModule?.launchImageLibraryAsync) {
      Alert.alert(
        'Logo',
        'Moduł galerii nie jest dostępny — wklej link lub URI obrazka w polu Logo.'
      );
      return;
    }
    const perm = await ImagePickerModule.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Uprawnienia', 'Zezwól na dostęp do galerii, aby dodać logo.');
      return;
    }
    const res = await ImagePickerModule.launchImageLibraryAsync({
      mediaTypes: ImagePickerModule.MediaTypeOptions?.Images ?? ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setTokenLogoUri(res.assets[0].uri);
    }
  };

  const handleCreateToken = async () => {
    const cleanName = tokenName.trim();
    const cleanSymbol = tokenSymbol.trim().toUpperCase();
    const price = parsePositiveNumber(tokenPrice);
    const supply = parsePositiveNumber(tokenSupply) ?? 1000;
    if (!cleanName || !cleanSymbol || !price) {
      Alert.alert('Błąd', 'Podaj nazwę, symbol oraz poprawną cenę (> 0).');
      return;
    }
    const newToken = {
      id: `TKN_${Date.now()}`,
      name: cleanName,
      symbol: cleanSymbol,
      pricePln: price,
      balance: supply,
      logoUri: tokenLogoUri.trim(),
      owner: activeAddress || 'LOCAL',
    };
    const nextTokens = [newToken, ...tokens];
    setTokens(nextTokens);
    await AsyncStorage.setItem(STORAGE_KEYS.tokens, JSON.stringify(nextTokens));
    await appendTx({
      id: `${Date.now()}`,
      type: 'CREATE_TOKEN',
      summary: `Utworzono ${supply} ${cleanSymbol} (${formatPln(price)})`,
    });
    setTokenName('');
    setTokenSymbol('');
    setTokenPrice('1.00');
    setTokenSupply('1000');
    setTokenLogoUri('');
    setActiveTab('tokens');
  };
  const handleShareAddress = async () => {
    if (!activeAddress) return;
    await Share.share({
      message: `Sieć ${NETWORK_CONFIG.networkName} (${NETWORK_CONFIG.symbol}) — adres odbioru: ${activeAddress}`,
    });
  };

  const openSendFor = (assetId = 'NATIVE') => {
    setSendAssetId(assetId);
    setSendTo('');
    setSendAmount('');
    setSendModalVisible(true);
  };

  const handleSendTransfer = async () => {
    const to = sendTo.trim();
    const amount = parsePositiveNumber(sendAmount);
    if (!isValidAddress(to) || !amount) {
      Alert.alert('Błąd', 'Podaj poprawny adres odbiorcy 0x i kwotę > 0.');
      return;
    }
    if (sendAssetId === 'NATIVE') {
      setLoading(true);
      try {
        const wei = BigInt(Math.round(amount * 1e6)) * 1000000000000n;
        const hash = await rpcCall('eth_sendTransaction', [
          { from: activeAddress, to, value: `0x${wei.toString(16)}` },
        ]);
        await appendTx({
          id: `${Date.now()}`,
          type: 'SEND_NATIVE',
          summary: `Wysłano ${amount} ${NETWORK_CONFIG.symbol} → ${to} (${hash || 'ok'})`,
        });
        await refreshBalance(activeAddress);
        setSendModalVisible(false);
      } catch (err) {
        Alert.alert('Wysyłka', err.message || 'Błąd wysyłki w sieci RPC.');
      } finally {
        setLoading(false);
      }
      return;
    }
    const target = tokens.find((t) => t.id === sendAssetId);
    if (!target || target.balance < amount) {
      Alert.alert('Saldo', 'Za mało tokenów na koncie.');
      return;
    }
    const nextTokens = tokens.map((t) =>
      t.id === sendAssetId ? { ...t, balance: t.balance - amount } : t
    );
    setTokens(nextTokens);
    await AsyncStorage.setItem(STORAGE_KEYS.tokens, JSON.stringify(nextTokens));
    await appendTx({
      id: `${Date.now()}`,
      type: 'SEND_TOKEN',
      summary: `Wysłano ${amount} ${target.symbol} → ${to}`,
    });
    setSendModalVisible(false);
  };
  const portfolioValuePln = useMemo(() => {
    const tokensTotal = tokens.reduce(
      (acc, t) => acc + Number(t.balance || 0) * Number(t.pricePln || 0),
      0
    );
    return tokensTotal;
  }, [tokens]);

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
        <Text style={styles.muted}>
          RPC: {NETWORK_CONFIG.rpcUrl} · Chain ID: {NETWORK_CONFIG.chainId}
        </Text>

        <View style={styles.tabs}>
          {[
            ['wallet', 'Portfel'],
            ['tokens', `Tokeny (${tokens.length})`],
            ['create', '+ Token'],
            ['tx', 'Historia'],
          ].map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.tab, activeTab === key && styles.tabActive]}
              onPress={() => setActiveTab(key)}
            >
              <Text style={[styles.tabText, activeTab === key && styles.tabTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {activeTab === 'wallet' && (
          <>
            <View style={styles.card}>
              <Text style={styles.muted}>Adres aktywny</Text>
              <Text style={styles.mono}>{activeAddress || 'Brak portfela'}</Text>
              <Text style={styles.balance}>
                {balanceBog} {NETWORK_CONFIG.symbol}
              </Text>
              <Text style={styles.muted}>
                Wartość tokenów: {formatPln(portfolioValuePln)} · BTC ref: {formatPln(pricePln)}
              </Text>
            </View>

            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={handleCreateWallet}>
                <Text style={styles.btnText}>Nowy</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => setRecoverModalVisible(true)}>
                <Text style={styles.btnText}>Przywróć</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={handleTopUp} disabled={loading}>
                <Text style={styles.btnText}>{loading ? '...' : 'Doładuj'}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.row}>
              <TouchableOpacity
                style={styles.btn}
                onPress={() => setReceiveModalVisible(true)}
                disabled={!activeAddress}
              >
                <Text style={styles.btnText}>Odbierz</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.btn}
                onPress={() => openSendFor('NATIVE')}
                disabled={!activeAddress}
              >
                <Text style={styles.btnText}>Wyślij {NETWORK_CONFIG.symbol}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        {activeTab === 'tokens' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Twoje tokeny</Text>
            {tokens.length === 0 ? (
              <Text style={styles.muted}>Brak tokenów. Przejdź do „+ Token”.</Text>
            ) : (
              tokens.map((t) => (
                <View key={t.id} style={styles.tokenRow}>
                  {t.logoUri ? (
                    <Image source={{ uri: t.logoUri }} style={styles.logo} />
                  ) : (
                    <View style={styles.logoPlaceholder}>
                      <Text style={styles.btnText}>{t.symbol.slice(0, 2)}</Text>
                    </View>
                  )}
                  <View style={styles.flex1}>
                    <Text style={styles.tokenName}>
                      {t.name} ({t.symbol})
                    </Text>
                    <Text style={styles.muted}>
                      Saldo: {t.balance} · Cena: {formatPln(t.pricePln)}
                    </Text>
                  </View>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => openSendFor(t.id)}>
                    <Text style={styles.btnText}>Wyślij</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        )}
        {activeTab === 'create' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Utwórz własny token</Text>
            <TextInput
              style={styles.input}
              value={tokenName}
              onChangeText={setTokenName}
              placeholder="Nazwa tokena (np. Złoto Sitarza)"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.input}
              value={tokenSymbol}
              onChangeText={setTokenSymbol}
              placeholder="Symbol (np. ZLS)"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.input}
              value={tokenPrice}
              onChangeText={setTokenPrice}
              placeholder="Cena w PLN (np. 12.50)"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="decimal-pad"
            />
            <TextInput
              style={styles.input}
              value={tokenSupply}
              onChangeText={setTokenSupply}
              placeholder="Podaż początkowa (np. 1000)"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="numeric"
            />
            <TextInput
              style={styles.input}
              value={tokenLogoUri}
              onChangeText={setTokenLogoUri}
              placeholder="Link lub URI logo (opcjonalnie)"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={handlePickLogo}>
                <Text style={styles.btnText}>Wybierz logo z galerii</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={handleCreateToken}>
                <Text style={styles.btnText}>Zapisz token</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        {activeTab === 'tx' && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Historia operacji</Text>
            {txHistory.length === 0 ? (
              <Text style={styles.muted}>Brak zapisanych operacji.</Text>
            ) : (
              txHistory.map((item) => (
                <View key={item.id} style={styles.txItem}>
                  <Text style={styles.mono}>
                    {item.type}: {item.summary}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
      <Modal visible={recoverModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Przywróć adres</Text>
            <TextInput
              style={styles.input}
              value={recoverInput}
              onChangeText={setRecoverInput}
              placeholder="0x..."
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={() => setRecoverModalVisible(false)}>
                <Text style={styles.btnText}>Anuluj</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={handleRecoverWallet}>
                <Text style={styles.btnText}>Zapisz</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={receiveModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Odbiór środków i tokenów</Text>
            <Text style={styles.mono}>{activeAddress}</Text>
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={handleShareAddress}>
                <Text style={styles.btnText}>Udostępnij / Kopiuj</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => setReceiveModalVisible(false)}>
                <Text style={styles.btnText}>Zamknij</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={sendModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Wyślij</Text>
            <TextInput
              style={styles.input}
              value={sendTo}
              onChangeText={setSendTo}
              placeholder="Adres odbiorcy 0x..."
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={sendAmount}
              onChangeText={setSendAmount}
              placeholder="Ilość"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="decimal-pad"
            />
            <View style={styles.row}>
              <TouchableOpacity style={styles.btn} onPress={() => setSendModalVisible(false)}>
                <Text style={styles.btnText}>Anuluj</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={handleSendTransfer} disabled={loading}>
                <Text style={styles.btnText}>{loading ? '...' : 'Wyślij'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12 },
  flex1: { flex: 1 },
  title: { color: COLORS.yellow, fontSize: 22, fontWeight: '700' },
  sectionTitle: { color: COLORS.yellow, fontSize: 16, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  tabActive: { backgroundColor: COLORS.yellowSoft },
  tabText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: COLORS.yellow },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 10,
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
  smallBtn: {
    backgroundColor: COLORS.yellowSoft,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  btnText: { color: COLORS.yellow, fontWeight: '700', fontSize: 12 },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.cardAlt,
    padding: 10,
    borderRadius: 10,
  },
  logo: { width: 40, height: 40, borderRadius: 20 },
  logoPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.yellowSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenName: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  txItem: { backgroundColor: COLORS.cardAlt, padding: 10, borderRadius: 8 },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  input: {
    color: '#FFFFFF',
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
});
