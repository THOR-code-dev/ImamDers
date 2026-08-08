import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../lib/supabase';
import BroadcastModal from '../../../components/BroadcastModal';

type School = { id: string; name: string; class_count: number; teacher_count: number };
type UserItem = { id: string; full_name: string | null; email: string; role: string; school_names: string };

export default function SuperAdminDashboard() {
    const { user } = useAuth();
    const [schools, setSchools] = useState<School[]>([]);
    const [users, setUsers] = useState<UserItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'schools' | 'users'>('schools');
    const [broadcastModalVisible, setBroadcastModalVisible] = useState(false);

    // Add school modal
    const [schoolModal, setSchoolModal] = useState(false);
    const [schoolName, setSchoolName] = useState('');
    const [saving, setSaving] = useState(false);

    const fetchData = async () => {
        setLoading(true);
        await Promise.all([fetchSchools(), fetchUsers()]);
        setLoading(false);
    };

    const fetchSchools = async () => {
        const { data } = await supabase.from('schools').select('id, name').order('name');
        if (!data) return;

        const enriched = await Promise.all(
            data.map(async (s) => {
                const { count: classCount } = await supabase.from('classes').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
                const { count: teacherCount } = await supabase.from('teacher_schools').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
                return { id: s.id, name: s.name, class_count: classCount ?? 0, teacher_count: teacherCount ?? 0 };
            })
        );
        setSchools(enriched);
    };

    const fetchUsers = async () => {
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, role').order('full_name');
        if (!profiles) return;

        const enriched = await Promise.all(
            profiles.map(async (p) => {
                const schoolTable = p.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
                const { data: tsData } = await supabase
                    .from(schoolTable)
                    .select('school_id')
                    .eq('user_id', p.id);

                let school_names = '-';
                if (tsData && tsData.length > 0) {
                    const schoolIds = tsData.map((s: any) => s.school_id);
                    const { data: schoolsData } = await supabase.from('schools').select('name').in('id', schoolIds);
                    school_names = schoolsData?.map((s: any) => s.name).join(', ') || '-';
                }
                return { id: p.id, full_name: p.full_name, email: p.full_name ?? p.id, role: p.role, school_names };
            })
        );
        setUsers(enriched);
    };

    useEffect(() => { fetchData(); }, []);

    const addSchool = async () => {
        if (!schoolName.trim()) return;
        setSaving(true);
        const { error } = await supabase.from('schools').insert({ name: schoolName.trim() });
        if (error) Alert.alert('Hata', 'Okul eklenemedi.');
        else { setSchoolName(''); setSchoolModal(false); fetchSchools(); }
        setSaving(false);
    };

    const deleteSchool = (id: string, name: string) => {
        Alert.alert('Okulu Sil', `"${name}" okulunu silmek istediğinize emin misiniz?`, [
            { text: 'İptal', style: 'cancel' },
            {
                text: 'Sil', style: 'destructive', onPress: async () => {
                    await supabase.from('schools').delete().eq('id', id);
                    fetchSchools();
                }
            }
        ]);
    };

    const roleLabel = (role: string) => {
        if (role === 'super_admin') return { label: 'Süper Admin', color: '#7c3aed' };
        if (role === 'school_admin') return { label: 'Müdür', color: '#0891b2' };
        if (role === 'parent') return { label: 'Veli', color: '#ea580c' };
        return { label: 'Hoca', color: '#059669' };
    };

    return (
        <View style={styles.container}>
            {/* Tabs */}
            <View style={styles.tabs}>
                <TouchableOpacity
                    style={[styles.tab, activeTab === 'schools' && styles.tabActive]}
                    onPress={() => setActiveTab('schools')}
                >
                    <Text style={[styles.tabText, activeTab === 'schools' && styles.tabTextActive]}>Okullar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.tab, activeTab === 'users' && styles.tabActive]}
                    onPress={() => setActiveTab('users')}
                >
                    <Text style={[styles.tabText, activeTab === 'users' && styles.tabTextActive]}>Kullanıcılar</Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity 
                style={{ backgroundColor: '#4f46e5', margin: 16, marginBottom: 0, paddingVertical: 14, borderRadius: 12, alignItems: 'center' }}
                onPress={() => setBroadcastModalVisible(true)}
            >
                <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '700' }}>📢 Toplu Duyuru Gönder (Sistem / Okul / Sınıf)</Text>
            </TouchableOpacity>

            <ScrollView
                style={styles.content}
                refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} />}
            >
                {activeTab === 'schools' && (
                    <>
                        <TouchableOpacity style={styles.addBtn} onPress={() => setSchoolModal(true)}>
                            <Text style={styles.addBtnText}>+ Okul Ekle</Text>
                        </TouchableOpacity>
                        {schools.map((school) => (
                            <TouchableOpacity
                                key={school.id}
                                style={styles.card}
                                onPress={() => router.push(`/(app)/admin/school/${school.id}`)}
                            >
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.cardTitle}>{school.name}</Text>
                                    <Text style={styles.cardMeta}>{school.class_count} sınıf · {school.teacher_count} hoca</Text>
                                </View>
                                <View style={styles.cardActions}>
                                    <Text style={styles.arrowText}>Detay →</Text>
                                    <TouchableOpacity onPress={() => deleteSchool(school.id, school.name)} style={styles.deleteBtn}>
                                        <Text style={styles.deleteBtnText}>Sil</Text>
                                    </TouchableOpacity>
                                </View>
                            </TouchableOpacity>
                        ))}
                        {schools.length === 0 && !loading && (
                            <Text style={styles.emptyText}>Henüz okul eklenmemiş.</Text>
                        )}
                    </>
                )}

                {activeTab === 'users' && (
                    <>
                        <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/(app)/admin/users')}>
                            <Text style={styles.addBtnText}>+ Kullanıcı Yönet</Text>
                        </TouchableOpacity>
                        {users.map((u) => {
                            const { label, color } = roleLabel(u.role);
                            return (
                                <View key={u.id} style={styles.card}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.cardTitle}>{u.full_name ?? 'İsimsiz'}</Text>
                                        <Text style={styles.cardMeta}>Okul: {u.school_names}</Text>
                                    </View>
                                    <View style={[styles.roleBadge, { backgroundColor: color + '20' }]}>
                                        <Text style={[styles.roleText, { color }]}>{label}</Text>
                                    </View>
                                </View>
                            );
                        })}
                        {users.length === 0 && !loading && (
                            <Text style={styles.emptyText}>Kullanıcı bulunamadı.</Text>
                        )}
                    </>
                )}
            </ScrollView>

            {/* Add School Modal */}
            <Modal visible={schoolModal} transparent animationType="slide">
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Yeni Okul Ekle</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Okul adı"
                            value={schoolName}
                            onChangeText={setSchoolName}
                            autoFocus
                        />
                        <View style={styles.modalButtons}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setSchoolModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#2563eb' }]} onPress={addSchool}>
                                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ekle</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            <BroadcastModal
                visible={broadcastModalVisible}
                onClose={() => setBroadcastModalVisible(false)}
                userRole="super_admin"
                userId={user?.id}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f3f4f6' },
    tabs: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
    tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
    tabActive: { borderBottomWidth: 2, borderBottomColor: '#2563eb' },
    tabText: { fontSize: 15, color: '#6b7280', fontWeight: '500' },
    tabTextActive: { color: '#2563eb', fontWeight: '700' },
    content: { flex: 1, padding: 16 },
    addBtn: { backgroundColor: '#2563eb', padding: 14, borderRadius: 10, alignItems: 'center', marginBottom: 16 },
    addBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
    card: {
        backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 10,
        flexDirection: 'row', alignItems: 'center',
        shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 2,
    },
    cardTitle: { fontSize: 16, fontWeight: '600', color: '#1f2937' },
    cardMeta: { fontSize: 13, color: '#6b7280', marginTop: 3 },
    cardActions: { alignItems: 'flex-end', gap: 6 },
    arrowText: { fontSize: 13, color: '#3b82f6', fontWeight: '500' },
    deleteBtn: { backgroundColor: '#fee2e2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
    deleteBtnText: { color: '#ef4444', fontSize: 12, fontWeight: '600' },
    roleBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
    roleText: { fontSize: 12, fontWeight: '700' },
    emptyText: { textAlign: 'center', marginTop: 40, color: '#6b7280', fontSize: 15 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', width: '100%', borderRadius: 12, padding: 24 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
    input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 16 },
    modalButtons: { flexDirection: 'row', gap: 10 },
    modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
    modalBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});
