import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';

export default function AppLayout() {
  const { session, loading, role, signOut } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#2563eb" />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{
          title: role === 'super_admin' ? 'Admin Panel' : role === 'school_admin' ? 'Okul Yönetimi' : 'Sınıflarım',
          headerRight: () => (
            <TouchableOpacity onPress={signOut}>
              <Text style={{ color: '#ef4444', fontWeight: 'bold' }}>Çıkış</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <Stack.Screen name="class/[id]" options={{ title: 'Öğrenciler', headerBackTitle: 'Geri' }} />
      <Stack.Screen name="admin/school/[id]" options={{ title: 'Okul Detayı', headerBackTitle: 'Geri' }} />
      <Stack.Screen name="admin/users" options={{ title: 'Kullanıcılar', headerBackTitle: 'Geri' }} />
    </Stack>
  );
}
