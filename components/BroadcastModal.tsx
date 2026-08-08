import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';
import { supabase } from '../lib/supabase';

type Props = {
    visible: boolean;
    onClose: () => void;
    userRole: 'super_admin' | 'school_admin' | 'teacher';
    userId?: string;
    onSuccess?: () => void;
};

type OptionItem = { id: string; name: string };

export default function BroadcastModal({ visible, onClose, userRole, userId, onSuccess }: Props) {
    const [scope, setScope] = useState<'everyone' | 'school' | 'class'>(
        userRole === 'super_admin' ? 'everyone' : userRole === 'school_admin' ? 'school' : 'class'
    );
    const [schools, setSchools] = useState<OptionItem[]>([]);
    const [classes, setClasses] = useState<OptionItem[]>([]);
    const [selectedSchoolId, setSelectedSchoolId] = useState('');
    const [selectedClassId, setSelectedClassId] = useState('');
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);
    const [loadingOptions, setLoadingOptions] = useState(false);

    useEffect(() => {
        if (visible) {
            fetchOptions();
        }
    }, [visible, userRole, userId]);

    const fetchOptions = async () => {
        if (!userId) return;
        setLoadingOptions(true);
        try {
            if (userRole === 'super_admin') {
                const { data: scData } = await supabase.from('schools').select('id, name').order('name');
                const { data: clData } = await supabase.from('classes').select('id, name, schools(name)').order('name');
                if (scData) {
                    setSchools(scData);
                    if (scData.length > 0) setSelectedSchoolId(scData[0].id);
                }
                if (clData) {
                    const mappedCl = clData.map((c: any) => ({
                        id: c.id,
                        name: `${c.name} (${c.schools?.name || ''})`
                    }));
                    setClasses(mappedCl);
                    if (mappedCl.length > 0) setSelectedClassId(mappedCl[0].id);
                }
            } else if (userRole === 'school_admin') {
                const { data: saData } = await supabase
                    .from('school_admins')
                    .select('school_id, schools(id, name)')
                    .eq('user_id', userId);
                if (saData && saData.length > 0) {
                    const scList = saData.map((s: any) => ({ id: s.schools.id, name: s.schools.name }));
                    setSchools(scList);
                    setSelectedSchoolId(scList[0].id);

                    const schoolIds = scList.map(s => s.id);
                    const { data: clData } = await supabase
                        .from('classes')
                        .select('id, name, schools(name)')
                        .in('school_id', schoolIds)
                        .order('name');
                    if (clData) {
                        const mappedCl = clData.map((c: any) => ({
                            id: c.id,
                            name: `${c.name} (${c.schools?.name || ''})`
                        }));
                        setClasses(mappedCl);
                        if (mappedCl.length > 0) setSelectedClassId(mappedCl[0].id);
                    }
                }
            } else if (userRole === 'teacher') {
                const { data: tcData } = await supabase
                    .from('teacher_classes')
                    .select('class_id, classes(id, name, schools(name))')
                    .eq('user_id', userId);
                if (tcData && tcData.length > 0) {
                    const mappedCl = tcData.map((tc: any) => ({
                        id: tc.classes.id,
                        name: `${tc.classes.name} (${tc.classes.schools?.name || ''})`
                    }));
                    setClasses(mappedCl);
                    setSelectedClassId(mappedCl[0].id);
                }
            }
        } catch (e) {
            console.error('Error fetching broadcast options:', e);
        } finally {
            setLoadingOptions(false);
        }
    };

    const handleSend = async () => {
        if (!title.trim() || !message.trim()) {
            Alert.alert('Eksik Bilgi', 'Lütfen duyuru başlığı ve mesajını doldurun.');
            return;
        }

        setSending(true);
        try {
            let targetParents: { parent_id: string; student_id?: string }[] = [];

            if (scope === 'everyone') {
                const { data: pData } = await supabase.from('profiles').select('id').eq('role', 'parent');
                if (pData) {
                    targetParents = pData.map(p => ({ parent_id: p.id }));
                }
            } else if (scope === 'school') {
                if (!selectedSchoolId) {
                    Alert.alert('Uyarı', 'Lütfen bir okul seçin.');
                    setSending(false);
                    return;
                }
                const { data: schoolClasses } = await supabase.from('classes').select('id').eq('school_id', selectedSchoolId);
                const classIds = schoolClasses?.map(c => c.id) || [];
                if (classIds.length > 0) {
                    const { data: stdData } = await supabase.from('students').select('id').in('class_id', classIds);
                    const studentIds = stdData?.map(s => s.id) || [];
                    if (studentIds.length > 0) {
                        const { data: pLinks } = await supabase.from('student_parents').select('parent_id, student_id').in('student_id', studentIds);
                        if (pLinks) targetParents = pLinks;
                    }
                }
            } else if (scope === 'class') {
                if (!selectedClassId) {
                    Alert.alert('Uyarı', 'Lütfen bir sınıf seçin.');
                    setSending(false);
                    return;
                }
                const { data: stdData } = await supabase.from('students').select('id').eq('class_id', selectedClassId);
                const studentIds = stdData?.map(s => s.id) || [];
                if (studentIds.length > 0) {
                    const { data: pLinks } = await supabase.from('student_parents').select('parent_id, student_id').in('student_id', studentIds);
                    if (pLinks) targetParents = pLinks;
                }
            }

            if (targetParents.length === 0) {
                Alert.alert('Uyarı', 'Seçilen kapsama ait bildirim gönderilecek veli bulunamadı.');
                setSending(false);
                return;
            }

            const uniqueTargetsMap: Record<string, any> = {};
            targetParents.forEach(t => {
                const key = `${t.parent_id}-${t.student_id || ''}`;
                if (!uniqueTargetsMap[key]) {
                    uniqueTargetsMap[key] = {
                        sender_id: userId,
                        parent_id: t.parent_id,
                        student_id: t.student_id || null,
                        title: title.trim(),
                        message: message.trim(),
                        is_read: false
                    };
                }
            });

            const toInsert = Object.values(uniqueTargetsMap);
            const { error } = await supabase.from('notifications').insert(toInsert);

            if (error) {
                Alert.alert('Hata', 'Duyuru gönderilemedi: ' + error.message);
            } else {
                Alert.alert('Başarılı', `Duyuru ${toInsert.length} veliye başarıyla gönderildi ve bildirimler iletildi!`);
                setTitle('');
                setMessage('');
                onClose();
                if (onSuccess) onSuccess();
            }
        } catch (e: any) {
            Alert.alert('Hata', e.message);
        } finally {
            setSending(false);
        }
    };

    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
                <View style={styles.content}>
                    <View style={styles.header}>
                        <Text style={styles.title}>📢 Toplu Duyuru Gönder</Text>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <Text style={styles.closeText}>✕</Text>
                        </TouchableOpacity>
                    </View>

                    <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
                        {/* Scope Selector */}
                        <Text style={styles.label}>Duyuru Kapsamı (Hedef):</Text>
                        <View style={styles.scopeContainer}>
                            {userRole === 'super_admin' && (
                                <TouchableOpacity
                                    style={[styles.scopeChip, scope === 'everyone' && styles.scopeChipActive]}
                                    onPress={() => setScope('everyone')}
                                >
                                    <Text style={[styles.scopeChipText, scope === 'everyone' && styles.scopeChipTextActive]}>
                                        🌐 Herkese (Tüm Veliler)
                                    </Text>
                                </TouchableOpacity>
                            )}
                            {(userRole === 'super_admin' || userRole === 'school_admin') && (
                                <TouchableOpacity
                                    style={[styles.scopeChip, scope === 'school' && styles.scopeChipActive]}
                                    onPress={() => setScope('school')}
                                >
                                    <Text style={[styles.scopeChipText, scope === 'school' && styles.scopeChipTextActive]}>
                                        🏫 Tüm Okul
                                    </Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity
                                style={[styles.scopeChip, scope === 'class' && styles.scopeChipActive]}
                                onPress={() => setScope('class')}
                            >
                                <Text style={[styles.scopeChipText, scope === 'class' && styles.scopeChipTextActive]}>
                                    📂 Sınıf Geneli
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {/* Options Selection */}
                        {loadingOptions ? (
                            <ActivityIndicator size="small" color="#4f46e5" style={{ marginVertical: 12 }} />
                        ) : (
                            <>
                                {scope === 'school' && schools.length > 0 && (
                                    <View style={styles.fieldGroup}>
                                        <Text style={styles.label}>Hedef Okul:</Text>
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginVertical: 6 }}>
                                            {schools.map(s => (
                                                <TouchableOpacity
                                                    key={s.id}
                                                    style={[styles.optionChip, selectedSchoolId === s.id && styles.optionChipActive]}
                                                    onPress={() => setSelectedSchoolId(s.id)}
                                                >
                                                    <Text style={[styles.optionChipText, selectedSchoolId === s.id && styles.optionChipTextActive]}>
                                                        {s.name}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>
                                    </View>
                                )}

                                {scope === 'class' && classes.length > 0 && (
                                    <View style={styles.fieldGroup}>
                                        <Text style={styles.label}>Hedef Sınıf:</Text>
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginVertical: 6 }}>
                                            {classes.map(c => (
                                                <TouchableOpacity
                                                    key={c.id}
                                                    style={[styles.optionChip, selectedClassId === c.id && styles.optionChipActive]}
                                                    onPress={() => setSelectedClassId(c.id)}
                                                >
                                                    <Text style={[styles.optionChipText, selectedClassId === c.id && styles.optionChipTextActive]}>
                                                        {c.name}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>
                                    </View>
                                )}
                            </>
                        )}

                        {/* Title */}
                        <Text style={styles.label}>Duyuru Başlığı:</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="Örn: Okul Genel Duyurusu / Veli Toplantısı"
                            value={title}
                            onChangeText={setTitle}
                        />

                        {/* Message */}
                        <Text style={styles.label}>Duyuru Mesajı:</Text>
                        <TextInput
                            style={[styles.input, styles.textArea]}
                            placeholder="İletilecek duyuru mesajını buraya yazın..."
                            value={message}
                            onChangeText={setMessage}
                            multiline
                            numberOfLines={4}
                        />
                    </ScrollView>

                    <View style={styles.footer}>
                        <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
                            <Text style={styles.cancelText}>İptal</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.submitBtn} onPress={handleSend} disabled={sending}>
                            {sending ? (
                                <ActivityIndicator color="#fff" />
                            ) : (
                                <Text style={styles.submitText}>📢 Duyuruyu Gönder</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    content: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%', padding: 20 },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingBottom: 12 },
    title: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
    closeBtn: { padding: 6, backgroundColor: '#f1f5f9', borderRadius: 20 },
    closeText: { fontSize: 16, fontWeight: 'bold', color: '#64748b' },
    body: { marginVertical: 8 },
    label: { fontSize: 14, fontWeight: '600', color: '#334155', marginTop: 10, marginBottom: 6 },
    scopeContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
    scopeChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#cbd5e1' },
    scopeChipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
    scopeChipText: { fontSize: 13, fontWeight: '600', color: '#475569' },
    scopeChipTextActive: { color: '#ffffff' },
    fieldGroup: { marginBottom: 10 },
    optionChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', marginRight: 8 },
    optionChipActive: { backgroundColor: '#3b82f6', borderColor: '#3b82f6' },
    optionChipText: { fontSize: 13, color: '#334155', fontWeight: '500' },
    optionChipTextActive: { color: '#ffffff', fontWeight: '700' },
    input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12, fontSize: 15, color: '#0f172a' },
    textArea: { height: 100, textAlignVertical: 'top' },
    footer: { flexDirection: 'row', gap: 12, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
    cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: '#f1f5f9', alignItems: 'center' },
    cancelText: { fontSize: 15, fontWeight: '600', color: '#64748b' },
    submitBtn: { flex: 2, paddingVertical: 14, borderRadius: 12, backgroundColor: '#4f46e5', alignItems: 'center' },
    submitText: { fontSize: 15, fontWeight: '700', color: '#ffffff' }
});
