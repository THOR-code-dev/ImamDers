import { Slot } from 'expo-router';
import { AuthProvider } from '../context/AuthContext';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Updates from 'expo-updates';

export default function RootLayout() {
  const [downloading, setDownloading] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    async function checkUpdates() {
      if (__DEV__) return;
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          setDownloading(true);
          await Updates.fetchUpdateAsync();
          setDownloading(false);
          setUpdateReady(true);
        }
      } catch (error) {
        console.log('Update check failed:', error);
      }
    }
    checkUpdates();
  }, []);

  const handleReload = async () => {
    try {
      await Updates.reloadAsync();
    } catch (e) {
      console.log('Reload failed:', e);
    }
  };

  // Eğer güncelleme indiriliyorsa veya hazırsa premium güncelleme ekranını göster
  if (downloading || updateReady) {
    return (
      <View style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.card}>
          <Text style={styles.logo}>✨</Text>
          <Text style={styles.title}>Yeni Güncelleme Mevcut</Text>
          <Text style={styles.subtitle}>
            Uygulamamızı daha stabil hale getirmek ve yeni özellikleri eklemek için yeni bir güncelleme yayınladık.
          </Text>

          {downloading && (
            <View style={styles.statusContainer}>
              <ActivityIndicator size="large" color="#4f46e5" style={{ marginBottom: 16 }} />
              <Text style={styles.statusText}>Güncelleme indiriliyor, lütfen bekleyin...</Text>
            </View>
          )}

          {updateReady && (
            <View style={styles.statusContainer}>
              <TouchableOpacity style={styles.button} onPress={handleReload}>
                <Text style={styles.buttonText}>Güncellemeyi Uygula & Yeniden Başlat</Text>
              </TouchableOpacity>
              <Text style={styles.infoText}>Uygulama saniyeler içinde yeni sürümle açılacaktır.</Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Slot />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a', // Slate 900
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#1e293b', // Slate 800
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 8,
    borderWidth: 1,
    borderColor: '#334155', // Slate 700
  },
  logo: {
    fontSize: 50,
    marginBottom: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    color: '#94a3b8', // Slate 400
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  statusContainer: {
    alignItems: 'center',
    width: '100%',
  },
  statusText: {
    fontSize: 14,
    color: '#e2e8f0',
    textAlign: 'center',
    fontWeight: '600',
  },
  button: {
    backgroundColor: '#4f46e5', // Indigo 600
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
    marginBottom: 12,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  infoText: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
  },
});
