import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator, Alert, Modal,
    RefreshControl, ScrollView, StyleSheet,
    Text, TouchableOpacity, View
} from 'react-native';
import { supabase } from '../../../lib/supabase';

type UserItem = {
    id: string;
    full_name: string | null;
    role: string;
    assigned_schools: { id: string; name: string }[];
};

type School = { id: string; name: string };

const ROLES = [
    { value: 'parent', label: 'Veli', color: '#ea580c' },
    { value: 'teacher', label: 'Öğretmen', color: '#059669' },
    { value: 'school_admin', label: 'Müdür', color: '#0891b2' },
    { value: 'super_admin', label: 'Süper Admin', color: '#7c3aed' },
];

export default function UsersScreen() {
    const [users, setUsers] = useState<UserItem[]>([]);
    const [schools, setSchools] = useState<School[]>([]);
    const [loading, setLoading] = useState(true);

    const [editModal, setEditModal] = useState(false);
    const [selectedUser, setSelectedUser] = useState<UserItem | null>(null);
    const [selectedRole, setSelectedRole] = useState('teacher');
    const [saving, setSaving] = useState(false);

    const [schoolModal, setSchoolModal] = useState(false);
    const [selectedSchool, setSelectedSchool] = useState<string | null>(null);

    const fetchData = async () => {
        setLoading(true);
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, role').order('full_name');
        const { data: schoolsData } = await supabase.from('schools').select('id, name').order('name');
        if (schoolsData) setSchools(schoolsData);

        if (profiles) {
            const enriched = await Promise.all(
                profiles.map(async (p) => {
                    const schoolTable = p.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
                    const { data: tsData } = await supabase
                        .from(schoolTable).select('school_id').eq('user_id', p.id);

                    let assigned_schools: { id: string; name: string }[] = [];
                    if (tsData && tsData.length > 0) {
                        const schoolIds = tsData.map((s: any) => s.school_id);
                        const { data: sData } = await supabase.from('schools').select('id, name').in('id', schoolIds);
                        assigned_schools = sData ?? [];
                    }
                    return { id: p.id, full_name: p.full_name, role: p.role, assigned_schools };
                })
            );
            setUsers(enriched);
        }
        setLoading(false);
    };

    useEffect(() => { fetchData(); }, []);

    const openEdit = (user: UserItem) => {
        setSelectedUser(user);
        setSelectedRole(user.role);
        setEditModal(true);
    };

    const saveRole = async () => {
        if (!selectedUser) return;
        setSaving(true);
        const { error } = await supabase.from('profiles').update({ role: selectedRole }).eq('id', selectedUser.id);
        setSaving(false);
        if (error) { Alert.alert('Hata', 'Rol güncellenemedi: ' + error.message); return; }
        setEditModal(false);
        fetchData();
    };

    const openSchoolModal = (user: UserItem) => {
        setSelectedUser(user);
        setSelectedSchool(null);
        setSchoolModal(true);
    };

    const assignSchool = async () => {
        if (!selectedUser || !selectedSchool) return;
        setSaving(true);
        const schoolTable = selectedUser.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
        const { error } = await supabase
            .from(schoolTable)
            .insert({ user_id: selectedUser.id, school_id: selectedSchool });
        setSaving(false);
        if (error && error.code !== '23505') {
            Alert.alert('Hata', 'Okul atanamadı: ' + error.message); return;
        }
        setSelectedSchool(null);
        fetchData();
    };

    const removeSchool = async (user: UserItem, schoolId: string, schoolName: string) => {
        Alert.alert(
            'Okul Atamasını Kaldır',
            `"${schoolName}" atamasını kaldırmak istiyor musunuz?`,
            [
                { text: 'İptal', style: 'cancel' },
                {
                    text: 'Kaldır', style: 'destructive', onPress: async () => {
                        const schoolTable = user.role === 'school_admin' ? 'school_admins' : 'teacher_schools';
                        await supabase.from(schoolTable)
                            .delete()
                            .eq('user_id', user.id)
                            .eq('school_id', schoolId);
                        fetchData();
                    }
                }
            ]
        );
    };

    const roleInfo = (role: string) => ROLES.find(r => r.value === role) ?? ROLES[0];

    return (
        <View style={styles.container}>
            <ScrollView
                style={styles.content}
                refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} />}
            >
                {users.map((u) => {
                    const { label, color } = roleInfo(u.role);
                    return (
                        <View key={u.id} style={styles.card}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.cardTitle}>{u.full_name ?? 'İsimsiz'}</Text>
                                <View style={[styles.roleBadge, { backgroundColor: color + '20', marginBottom: 6 }]}>
                                    <Text style={[styles.roleText, { color }]}>{label}</Text>
                                </View>
                                {/* Atanmış okullar — her birinin yanında X butonu */}
                                {u.assigned_schools.length > 0 ? (
                                    u.assigned_schools.map((s) => (
                                        <View key={s.id} style={styles.schoolTag}>
                                            <Text style={styles.schoolTagText}>{s.name}</Text>
                                            <TouchableOpacity onPress={() => removeSchool(u, s.id, s.name)}>
                                                <Text style={styles.removeX}>✕</Text>
                                            </TouchableOpacity>
                                        </View>
                                    ))
                                ) : (
                                    <Text style={styles.noSchool}>Okul atanmamış</Text>
                                )}
                            </View>
                            <View style={styles.actions}>
                                <TouchableOpacity style={styles.editBtn} onPress={() => openEdit(u)}>
                                    <Text style={styles.editBtnText}>Rol</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.assignBtn} onPress={() => openSchoolModal(u)}>
                                    <Text style={styles.assignBtnText}>+ Okul</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    );
                })}
                {users.length === 0 && !loading && (
                    <Text style={styles.emptyText}>Kullanıcı bulunamadı.</Text>
                )}
            </ScrollView>

            {/* Rol Değiştir Modal */}
            <Modal visible={editModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>{selectedUser?.full_name ?? 'Kullanıcı'} - Rol</Text>
                        {ROLES.map((r) => (
                            <TouchableOpacity
                                key={r.value}
                                style={[styles.roleOption, selectedRole === r.value && { backgroundColor: r.color }]}
                                onPress={() => setSelectedRole(r.value)}
                            >
                                <Text style={[styles.roleOptionText, selectedRole === r.value && { color: '#fff' }]}>{r.label}</Text>
                            </TouchableOpacity>
                        ))}
                        <View style={[styles.modalButtons, { marginTop: 16 }]}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setEditModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#2563eb' }]} onPress={saveRole}>
                                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Kaydet</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Okul Ata Modal */}
            <Modal visible={schoolModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, { maxHeight: '70%' }]}>
                        <Text style={styles.modalTitle}>{selectedUser?.full_name} - Okul Ata</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {schools.map((s) => (
                                <TouchableOpacity
                                    key={s.id}
                                    style={[styles.roleOption, selectedSchool === s.id && { backgroundColor: '#2563eb' }]}
                                    onPress={() => setSelectedSchool(s.id)}
                                >
                                    <Text style={[styles.roleOptionText, selectedSchool === s.id && { color: '#fff' }]}>{s.name}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <View style={[styles.modalButtons, { marginTop: 16 }]}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setSchoolModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.modalBtn, { backgroundColor: selectedSchool ? '#2563eb' : '#93c5fd' }]}
                                onPress={assignSchool} disabled={!selectedSchool}
                            >
                                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ata</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f3f4f6' },
    content: { flex: 1, padding: 16 },
    card: {
        backgroundColor: '#fff', padding: 16, borderRadius: 12, marginBottom: 10,
        flexDirection: 'row', alignItems: 'flex-start',
        shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 2,
    },
    cardTitle: { fontSize: 16, fontWeight: '600', color: '#1f2937', marginBottom: 4 },
    roleBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
    roleText: { fontSize: 12, fontWeight: '700' },
    schoolTag: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: '#f0fdf4', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
        marginTop: 4, alignSelf: 'flex-start',
    },
    schoolTagText: { fontSize: 12, color: '#166534', fontWeight: '500' },
    removeX: { fontSize: 12, color: '#ef4444', fontWeight: 'bold' },
    noSchool: { fontSize: 12, color: '#9ca3af', marginTop: 4 },
    actions: { gap: 6, alignItems: 'flex-end', marginLeft: 8 },
    editBtn: { backgroundColor: '#f3f4f6', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
    editBtnText: { color: '#374151', fontSize: 12, fontWeight: '600' },
    assignBtn: { backgroundColor: '#dbeafe', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
    assignBtnText: { color: '#2563eb', fontSize: 12, fontWeight: '600' },
    emptyText: { textAlign: 'center', marginTop: 40, color: '#6b7280', fontSize: 15 },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', width: '100%', borderRadius: 12, padding: 24 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
    modalButtons: { flexDirection: 'row', gap: 10 },
    modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
    modalBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
    roleOption: { padding: 14, borderRadius: 8, marginBottom: 8, backgroundColor: '#f3f4f6' },
    roleOptionText: { fontSize: 15, color: '#1f2937', fontWeight: '500' },
});
