import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
    FlatList,
    RefreshControl,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from 'react-native';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../lib/supabase';

import BroadcastModal from '../../../components/BroadcastModal';

type School = { id: string; name: string; class_count: number; teacher_count: number };

export default function SchoolAdminDashboard() {
    const { user } = useAuth();
    const [schools, setSchools] = useState<School[]>([]);
    const [loading, setLoading] = useState(true);
    const [broadcastModalVisible, setBroadcastModalVisible] = useState(false);

    const fetchSchools = async () => {
        setLoading(true);
        const { data } = await supabase
            .from('school_admins')
            .select('school_id, schools(id, name)')
            .eq('user_id', user?.id);

        if (!data) { setLoading(false); return; }

        const enriched = await Promise.all(
            data.map(async (item: any) => {
                const s = item.schools;
                const { count: classCount } = await supabase.from('classes').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
                const { count: teacherCount } = await supabase.from('teacher_schools').select('*', { count: 'exact', head: true }).eq('school_id', s.id);
                return { id: s.id, name: s.name, class_count: classCount ?? 0, teacher_count: teacherCount ?? 0 };
            })
        );
        setSchools(enriched);
        setLoading(false);
    };

    useEffect(() => { fetchSchools(); }, []);

    return (
        <View style={styles.container}>
            {/* Broadcast Action Button */}
            <TouchableOpacity 
                style={styles.broadcastBtn}
                onPress={() => setBroadcastModalVisible(true)}
            >
                <Text style={styles.broadcastBtnText}>📢 Okula Toplu Duyuru Gönder</Text>
            </TouchableOpacity>

            <FlatList
                data={schools}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchSchools} />}
                renderItem={({ item }) => (
                    <TouchableOpacity style={styles.card} onPress={() => router.push(`/(app)/admin/school/${item.id}`)}>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.cardTitle}>{item.name}</Text>
                            <Text style={styles.cardMeta}>{item.class_count} sınıf · {item.teacher_count} hoca</Text>
                        </View>
                        <Text style={styles.arrow}>Yönet →</Text>
                    </TouchableOpacity>
                )}
                ListEmptyComponent={
                    loading ? null : <Text style={styles.emptyText}>Yönettiğiniz okul bulunamadı.</Text>
                }
            />

            <BroadcastModal
                visible={broadcastModalVisible}
                onClose={() => setBroadcastModalVisible(false)}
                userRole="school_admin"
                userId={user?.id}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#f3f4f6' },
    broadcastBtn: {
        backgroundColor: '#4f46e5',
        marginHorizontal: 16,
        marginTop: 16,
        paddingVertical: 14,
        borderRadius: 14,
        alignItems: 'center',
        shadowColor: '#4f46e5',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 3,
    },
    broadcastBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
    list: { padding: 16 },
    card: {
        backgroundColor: '#fff', padding: 20, borderRadius: 12, marginBottom: 12,
        flexDirection: 'row', alignItems: 'center',
        shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
    },
    cardTitle: { fontSize: 18, fontWeight: '600', color: '#1f2937' },
    cardMeta: { fontSize: 13, color: '#6b7280', marginTop: 3 },
    arrow: { fontSize: 14, color: '#3b82f6', fontWeight: '500' },
    emptyText: { textAlign: 'center', marginTop: 40, color: '#6b7280', fontSize: 16 },
});
