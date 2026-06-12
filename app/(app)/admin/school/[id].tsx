import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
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
import { supabase } from '../../../../lib/supabase';

type ClassItem = { id: string; name: string; student_count: number };
type TeacherItem = { id: string; full_name: string | null; assigned_classes: { id: string; name: string }[] };
type UserOption = { id: string; full_name: string | null; role: string };

export default function SchoolDetailScreen() {
    const { id: schoolId } = useLocalSearchParams<{ id: string }>();
    const [schoolName, setSchoolName] = useState('');
    const [classes, setClasses] = useState<ClassItem[]>([]);
    const [teachers, setTeachers] = useState<TeacherItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<'classes' | 'teachers'>('classes');

    const [classModal, setClassModal] = useState(false);
    const [className, setClassName] = useState('');
    const [saving, setSaving] = useState(false);

    const [teacherModal, setTeacherModal] = useState(false);
    const [allUsers, setAllUsers] = useState<UserOption[]>([]);
    const [selectedUser, setSelectedUser] = useState<string | null>(null);

    const [assignClassModal, setAssignClassModal] = useState(false);
    const [selectedTeacher, setSelectedTeacher] = useState<TeacherItem | null>(null);
    const [selectedClass, setSelectedClass] = useState<string | null>(null);

    const fetchSchool = async () => {
        const { data } = await supabase.from('schools').select('name').eq('id', schoolId).single();
        if (data) setSchoolName(data.name);
    };

    const fetchClasses = async () => {
        const { data, error } = await supabase
            .from('classes')
            .select('id, name')
            .eq('school_id', schoolId)
            .order('name');

        if (error) { console.log('fetchClasses error:', error); return; }
        if (!data) return;

        const enriched = await Promise.all(
            data.map(async (c) => {
                const { count } = await supabase
                    .from('students')
                    .select('*', { count: 'exact', head: true })
                    .eq('class_id', c.id);
                return { id: c.id, name: c.name, student_count: count ?? 0 };
            })
        );
        setClasses(enriched);
    };

    const fetchTeachers = async () => {
        // Önce bu okula atanmış user_id'leri al
        const { data: tsData, error: tsError } = await supabase
            .from('teacher_schools')
            .select('user_id')
            .eq('school_id', schoolId);

        if (tsError) { console.log('teacher_schools error:', tsError); return; }
        if (!tsData || tsData.length === 0) { setTeachers([]); return; }

        const userIds = tsData.map((t: any) => t.user_id);

        // Profilleri ayrı çek
        const { data: profilesData, error: profilesError } = await supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', userIds);

        if (profilesError) { console.log('profiles error:', profilesError); return; }

        // Her öğretmenin atandığı sınıfları çek
        const enriched = await Promise.all(
            (profilesData ?? []).map(async (p: any) => {
                const { data: tcData } = await supabase
                    .from('teacher_classes')
                    .select('class_id')
                    .eq('user_id', p.id);

                let assigned_classes: { id: string; name: string }[] = [];
                if (tcData && tcData.length > 0) {
                    const classIds = tcData.map((tc: any) => tc.class_id);
                    const { data: classNames } = await supabase
                        .from('classes')
                        .select('id, name')
                        .in('id', classIds);
                    assigned_classes = classNames ?? [];
                }
                return { id: p.id, full_name: p.full_name, assigned_classes };
            })
        );
        setTeachers(enriched);
    };

    const fetchData = useCallback(async () => {
        setLoading(true);
        await Promise.all([fetchSchool(), fetchClasses(), fetchTeachers()]);
        setLoading(false);
    }, [schoolId]);

    useEffect(() => { fetchData(); }, [fetchData]);

    const addClass = async () => {
        if (!className.trim()) return;
        setSaving(true);
        const { error } = await supabase.from('classes').insert({ name: className.trim(), school_id: schoolId });
        setSaving(false);
        if (error) { Alert.alert('Hata', 'Sınıf eklenemedi: ' + error.message); return; }
        setClassName('');
        setClassModal(false);
        await fetchClasses();
    };

    const deleteClass = (id: string, name: string) => {
        Alert.alert('Sınıfı Sil', `"${name}" sınıfını silmek istediğinize emin misiniz?`, [
            { text: 'İptal', style: 'cancel' },
            {
                text: 'Sil', style: 'destructive', onPress: async () => {
                    await supabase.from('classes').delete().eq('id', id);
                    await fetchClasses();
                }
            }
        ]);
    };

    const openTeacherModal = async () => {
        const { data } = await supabase.from('profiles').select('id, full_name, role').eq('role', 'teacher').order('full_name');
        setAllUsers(data ?? []);
        setSelectedUser(null);
        setTeacherModal(true);
    };

    const assignTeacher = async () => {
        if (!selectedUser) return;
        setSaving(true);
        const { error } = await supabase
            .from('teacher_schools')
            .insert({ user_id: selectedUser, school_id: schoolId });
        setSaving(false);
        // 23505 = unique violation, zaten atanmış demek, hata sayma
        if (error && error.code !== '23505') {
            Alert.alert('Hata', 'Öğretmen atanamadı: ' + error.message);
            return;
        }
        setTeacherModal(false);
        await fetchTeachers();
    };

    const removeTeacher = (userId: string, name: string | null) => {
        Alert.alert('Öğretmeni Çıkar', `"${name ?? 'Bu öğretmen'}" okul atamasını kaldırmak istiyor musunuz?`, [
            { text: 'İptal', style: 'cancel' },
            {
                text: 'Kaldır', style: 'destructive', onPress: async () => {
                    await supabase.from('teacher_schools').delete().eq('user_id', userId).eq('school_id', schoolId);
                    await fetchTeachers();
                }
            }
        ]);
    };

    const openAssignClass = (teacher: TeacherItem) => {
        setSelectedTeacher(teacher);
        setSelectedClass(null);
        setAssignClassModal(true);
    };

    const removeClassFromTeacher = (teacher: TeacherItem, classId: string, className: string) => {
        Alert.alert(
            'Sınıf Atamasını Kaldır',
            `"${className}" atamasını kaldırmak istiyor musunuz?`,
            [
                { text: 'İptal', style: 'cancel' },
                {
                    text: 'Kaldır', style: 'destructive', onPress: async () => {
                        await supabase.from('teacher_classes')
                            .delete()
                            .eq('user_id', teacher.id)
                            .eq('class_id', classId);
                        await fetchTeachers();
                    }
                }
            ]
        );
    };

    const assignClassToTeacher = async () => {
        if (!selectedTeacher || !selectedClass) return;
        setSaving(true);
        const { error } = await supabase
            .from('teacher_classes')
            .insert({ user_id: selectedTeacher.id, class_id: selectedClass });
        setSaving(false);
        // 23505 = unique violation, zaten atanmış
        if (error && error.code !== '23505') {
            Alert.alert('Hata', 'Sınıf atanamadı: ' + error.message);
            return;
        }
        setAssignClassModal(false);
        await fetchTeachers();
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.schoolTitle}>{schoolName}</Text>
            </View>

            <View style={styles.tabs}>
                <TouchableOpacity style={[styles.tab, activeTab === 'classes' && styles.tabActive]} onPress={() => setActiveTab('classes')}>
                    <Text style={[styles.tabText, activeTab === 'classes' && styles.tabTextActive]}>Sınıflar ({classes.length})</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.tab, activeTab === 'teachers' && styles.tabActive]} onPress={() => setActiveTab('teachers')}>
                    <Text style={[styles.tabText, activeTab === 'teachers' && styles.tabTextActive]}>Öğretmenler ({teachers.length})</Text>
                </TouchableOpacity>
            </View>

            <ScrollView style={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchData} />}>
                {activeTab === 'classes' && (
                    <>
                        <TouchableOpacity style={styles.addBtn} onPress={() => setClassModal(true)}>
                            <Text style={styles.addBtnText}>+ Sınıf Ekle</Text>
                        </TouchableOpacity>
                        {classes.map((c) => (
                            <TouchableOpacity key={c.id} style={styles.card} onPress={() => router.push(`/(app)/class/${c.id}`)}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.cardTitle}>{c.name}</Text>
                                    <Text style={styles.cardMeta}>{c.student_count} öğrenci</Text>
                                </View>
                                <View style={styles.cardActions}>
                                    <Text style={styles.arrowText}>Detay →</Text>
                                    <TouchableOpacity onPress={() => deleteClass(c.id, c.name)} style={styles.deleteBtn}>
                                        <Text style={styles.deleteBtnText}>Sil</Text>
                                    </TouchableOpacity>
                                </View>
                            </TouchableOpacity>
                        ))}
                        {classes.length === 0 && !loading && <Text style={styles.emptyText}>Henüz sınıf eklenmemiş.</Text>}
                    </>
                )}

                {activeTab === 'teachers' && (
                    <>
                        <TouchableOpacity style={styles.addBtn} onPress={openTeacherModal}>
                            <Text style={styles.addBtnText}>+ Öğretmen Ata</Text>
                        </TouchableOpacity>
                        {teachers.map((t) => (
                            <View key={t.id} style={styles.card}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.cardTitle}>{t.full_name ?? 'İsimsiz'}</Text>
                                    {t.assigned_classes.length > 0 ? (
                                        t.assigned_classes.map((c) => (
                                            <View key={c.id} style={styles.classTag}>
                                                <Text style={styles.classTagText}>{c.name}</Text>
                                                <TouchableOpacity onPress={() => removeClassFromTeacher(t, c.id, c.name)}>
                                                    <Text style={styles.removeX}>✕</Text>
                                                </TouchableOpacity>
                                            </View>
                                        ))
                                    ) : (
                                        <Text style={styles.cardMeta}>Sınıf atanmamış</Text>
                                    )}
                                </View>
                                <View style={styles.cardActions}>
                                    <TouchableOpacity onPress={() => openAssignClass(t)} style={styles.assignBtn}>
                                        <Text style={styles.assignBtnText}>+ Sınıf</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => removeTeacher(t.id, t.full_name)} style={styles.deleteBtn}>
                                        <Text style={styles.deleteBtnText}>Çıkar</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        ))}
                        {teachers.length === 0 && !loading && <Text style={styles.emptyText}>Henüz öğretmen atanmamış.</Text>}
                    </>
                )}
            </ScrollView>

            {/* Add Class Modal */}
            <Modal visible={classModal} transparent animationType="slide">
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Yeni Sınıf Ekle</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Sınıf adı (örn: 5-A)"
                            value={className}
                            onChangeText={setClassName}
                            autoFocus
                        />
                        <View style={styles.modalButtons}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setClassModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#2563eb' }]} onPress={addClass}>
                                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ekle</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Assign Teacher Modal */}
            <Modal visible={teacherModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, { maxHeight: '70%' }]}>
                        <Text style={styles.modalTitle}>Öğretmen Seç</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {allUsers.length === 0 && (
                                <Text style={styles.emptyText}>Öğretmen rolünde kullanıcı bulunamadı.</Text>
                            )}
                            {allUsers.map((u) => (
                                <TouchableOpacity
                                    key={u.id}
                                    style={[styles.userOption, selectedUser === u.id && styles.userOptionSelected]}
                                    onPress={() => setSelectedUser(u.id)}
                                >
                                    <Text style={[styles.userOptionText, selectedUser === u.id && { color: '#fff' }]}>
                                        {u.full_name ?? 'İsimsiz'}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <View style={[styles.modalButtons, { marginTop: 16 }]}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setTeacherModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.modalBtn, { backgroundColor: selectedUser ? '#2563eb' : '#93c5fd' }]}
                                onPress={assignTeacher}
                                disabled={!selectedUser}
                            >
                                {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalBtnText}>Ata</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Assign Class to Teacher Modal */}
            <Modal visible={assignClassModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, { maxHeight: '70%' }]}>
                        <Text style={styles.modalTitle}>{selectedTeacher?.full_name ?? 'Öğretmen'} - Sınıf Ata</Text>
                        <ScrollView style={{ maxHeight: 300 }}>
                            {classes.length === 0 && (
                                <Text style={styles.emptyText}>Önce sınıf ekleyin.</Text>
                            )}
                            {classes.map((c) => (
                                <TouchableOpacity
                                    key={c.id}
                                    style={[styles.userOption, selectedClass === c.id && styles.userOptionSelected]}
                                    onPress={() => setSelectedClass(c.id)}
                                >
                                    <Text style={[styles.userOptionText, selectedClass === c.id && { color: '#fff' }]}>{c.name}</Text>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <View style={[styles.modalButtons, { marginTop: 16 }]}>
                            <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#ef4444' }]} onPress={() => setAssignClassModal(false)}>
                                <Text style={styles.modalBtnText}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.modalBtn, { backgroundColor: selectedClass ? '#2563eb' : '#93c5fd' }]}
                                onPress={assignClassToTeacher}
                                disabled={!selectedClass}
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
    header: { backgroundColor: '#2563eb', padding: 16 },
    schoolTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff' },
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
    assignBtn: { backgroundColor: '#dbeafe', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
    assignBtnText: { color: '#2563eb', fontSize: 12, fontWeight: '600' },
    emptyText: { textAlign: 'center', marginTop: 20, color: '#6b7280', fontSize: 15 },
    classTag: {
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: '#eff6ff', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
        marginTop: 4, alignSelf: 'flex-start',
    },
    classTagText: { fontSize: 12, color: '#1d4ed8', fontWeight: '500' },
    removeX: { fontSize: 12, color: '#ef4444', fontWeight: 'bold' },
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalContent: { backgroundColor: '#fff', width: '100%', borderRadius: 12, padding: 24 },
    modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
    input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 16 },
    modalButtons: { flexDirection: 'row', gap: 10 },
    modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
    modalBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
    userOption: { padding: 14, borderRadius: 8, marginBottom: 8, backgroundColor: '#f3f4f6' },
    userOptionSelected: { backgroundColor: '#2563eb' },
    userOptionText: { fontSize: 15, color: '#1f2937', fontWeight: '500' },
});
