"use client";

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { MoreVertical, Trash2, GitMerge, Plus, Edit2, User, FileText, Link as LinkIcon, Building2, MapPin, X, Search, ChevronDown, ChevronRight, Globe, PanelLeft, Star } from 'lucide-react';

type Target = {
  id: number;
  category: string;
  region: string | null;
  name: string;
  sort_order: number;
  furigana?: string | null;
  political_party?: string | null;
  relationship?: string | null;
};

const sortIndividualTargets = (a: Target, b: Target) => {
  const keyA = (a.furigana?.trim() || a.name).trim();
  const keyB = (b.furigana?.trim() || b.name).trim();
  return keyA.localeCompare(keyB, 'ja', { sensitivity: 'base' });
};

const sortTargetsForCategory = (category: string, list: Target[]) => {
  if (category === '個人') return [...list].sort(sortIndividualTargets);
  return [...list].sort((a, b) => a.sort_order - b.sort_order);
};
type ContactRecord = { id: number; target_id: number; date: string; title: string; content: string; jyc_attendees: any; target_attendees: string[]; linked_target_ids: number[]; document_urls: string[]; minutes_url: string; hp_article_url: string; author_name: string; created_at: string };
type Profile = { id: string; name: string; furigana?: string; attribute?: string; prefecture?: string; city?: string; photo_url?: string; is_core_member?: boolean };

const CATEGORIES = ['国政', '中央行政', '地方', '個人', 'その他'];

function PersonalInfoField({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  return (
    <div>
      <label className="block text-xs font-bold text-gray-500 mb-1">{label}</label>
      <input
        type="text"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onSave(draft.trim());
        }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        placeholder={placeholder}
        className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm outline-none focus:border-blue-500 bg-gray-50 focus:bg-white"
      />
    </div>
  );
}

export default function ContactsPage() {
  const [user, setUser] = useState<any>(null);
  const [currentAuthorName, setCurrentAuthorName] = useState('');

  const [targets, setTargets] = useState<Target[]>([]);
  const [records, setRecords] = useState<ContactRecord[]>([]);
  const [activeTarget, setActiveTarget] = useState<Target | null>(null);
  
  const [jycMembers, setJycMembers] = useState<Profile[]>([]);
  
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({'国政': true, '中央行政': true, '地方': true, '個人': true, 'その他': true});
  const [openRegions, setOpenRegions] = useState<Record<string, boolean>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ContactRecord[]>([]);
  const [searchMatchedTargets, setSearchMatchedTargets] = useState<Target[]>([]);

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTargetId, setEditingTargetId] = useState<number | null>(null);
  const [menuTargetId, setMenuTargetId] = useState<number | null>(null);
  const [mergeData, setMergeData] = useState<{ from: number; to: number | null } | null>(null);
  const [mergeSearchText, setMergeSearchText] = useState('');
  const [showMergeSuggestions, setShowMergeSuggestions] = useState(false);
  const [revealTargetId, setRevealTargetId] = useState<number | null>(null);
  const targetItemRefs = useRef<Record<number, HTMLLIElement | null>>({});
  const [formData, setFormData] = useState<Partial<ContactRecord>>({});
  
  const [targetAttendees, setTargetAttendees] = useState<string[]>([]);
  const [attendeeSearchText, setAttendeeSearchText] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const attendeeInputRef = useRef<HTMLInputElement>(null);

  const [jycAttendees, setJycAttendees] = useState<string[]>([]);
  const [jycSearchText, setJycSearchText] = useState('');
  const [showJycSuggestions, setShowJycSuggestions] = useState(false);
  const jycInputRef = useRef<HTMLInputElement>(null);

  // ★ 追加: ポップアップ用ステート
  const [selectedJycMember, setSelectedJycMember] = useState<Profile | null>(null);
  const [isMemberLoading, setIsMemberLoading] = useState(false);

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setUser(session.user);
        setCurrentAuthorName(session.user.user_metadata?.full_name || '名称未設定');
      }
      fetchTargets();
      fetchJycMembers();
    };
    init();
  }, []);

  useEffect(() => {
    if (activeTarget) fetchRecords(activeTarget.id);
  }, [activeTarget]);

  useEffect(() => {
    if (mergeData) {
      setMergeSearchText('');
      setShowMergeSuggestions(false);
    }
  }, [mergeData?.from]);

  useEffect(() => {
    if (revealTargetId == null) return;
    const id = revealTargetId;
    const timer = window.setTimeout(() => {
      targetItemRefs.current[id]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      setRevealTargetId(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [revealTargetId, openCategories, openRegions, targets]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchMatchedTargets([]);
      return;
    }

    const search = async () => {
      const [{ data: textRecords }, { data: matchedTargets }] = await Promise.all([
        supabase
          .from('contact_records')
          .select('*')
          .or(`title.ilike.%${q}%,content.ilike.%${q}%`)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('contact_targets')
          .select('*')
          .or(`name.ilike.%${q}%,furigana.ilike.%${q}%`),
      ]);

      const targets = matchedTargets || [];
      setSearchMatchedTargets(targets);

      const byId = new Map<number, ContactRecord>();
      (textRecords || []).forEach(r => byId.set(r.id, r));

      if (targets.length > 0) {
        const ids = targets.map(t => t.id);
        const [{ data: byTargetId }, { data: byLinked }] = await Promise.all([
          supabase.from('contact_records').select('*').in('target_id', ids),
          supabase.from('contact_records').select('*').overlaps('linked_target_ids', ids),
        ]);
        (byTargetId || []).forEach(r => byId.set(r.id, r));
        (byLinked || []).forEach(r => byId.set(r.id, r));
      }

      const { data: recent } = await supabase
        .from('contact_records')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(400);
      (recent || [])
        .filter(
          r =>
            r.target_attendees?.some((a: string) => a.includes(q)) ||
            (Array.isArray(r.jyc_attendees) &&
              r.jyc_attendees.some((item: unknown) => String(item).replace(/[\[\]"]/g, '').includes(q)))
        )
        .forEach(r => byId.set(r.id, r));

      setSearchResults(
        Array.from(byId.values()).sort((a, b) => {
          const byDate = b.date.localeCompare(a.date);
          return byDate !== 0 ? byDate : b.created_at.localeCompare(a.created_at);
        })
      );
    };
    search();
  }, [searchQuery]);

  const fetchTargets = async () => {
    const { data } = await supabase.from('contact_targets').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false });
    if (data) setTargets(data);
  };

  const fetchJycMembers = async () => {
    // 簡易版として基本情報のみ取得
    const { data } = await supabase.from('profiles').select('id, name, attribute, prefecture, city, photo_url, is_core_member, furigana').not('name', 'is', null);
    if (data) setJycMembers(data);
  };

  const fetchRecords = async (targetId: number) => {
    const { data } = await supabase
      .from('contact_records')
      .select('*')
      .or(`target_id.eq.${targetId},linked_target_ids.cs.{${targetId}}`)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false });
    if (data) setRecords(data);
  };

  const toggleCategory = (cat: string) => setOpenCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  const toggleRegion = (reg: string) => setOpenRegions(prev => ({ ...prev, [reg]: !prev[reg] }));

  const selectTargetAndReveal = (target: Target) => {
    setOpenCategories(prev => ({ ...prev, [target.category]: true }));
    if (target.category === '地方') {
      const regionKey = target.region || 'その他';
      setOpenRegions(prev => ({ ...prev, [regionKey]: true }));
    }
    setActiveTarget(target);
    setSearchQuery('');
    setRevealTargetId(target.id);
  };

  const mergeCandidates =
    mergeData == null
      ? []
      : targets.filter(t => {
          if (t.id === mergeData.from) return false;
          const q = mergeSearchText.trim().toLowerCase();
          if (!q) return true;
          return (
            t.name.toLowerCase().includes(q) ||
            (t.furigana?.toLowerCase().includes(q) ?? false)
          );
        });

  const handleAddTarget = async (category: string, region: string | null = null) => {
    const name = prompt('新しいコンタクト先の名前を入力してください');
    if (!name) return;
    const { data } = await supabase.from('contact_targets').insert([{ category, region, name }]).select().single();
    if (data) {
      setTargets([...targets, data]);
      setOpenCategories(prev => ({ ...prev, [category]: true }));
      if (region) setOpenRegions(prev => ({ ...prev, [region]: true }));
    }
  };

  const patchTarget = (id: number, patch: Partial<Target>) => {
    setTargets(prev => prev.map(t => (t.id === id ? { ...t, ...patch } : t)));
    setActiveTarget(prev => (prev?.id === id ? { ...prev, ...patch } : prev));
  };

  const handleUpdateTargetField = async (
    id: number,
    fields: Partial<Pick<Target, 'name' | 'furigana' | 'political_party' | 'relationship'>>
  ) => {
    const { error } = await supabase.from('contact_targets').update(fields).eq('id', id);
    if (error) {
      alert('❌ 保存に失敗しました\n' + error.message);
      return;
    }
    patchTarget(id, fields);
  };

  const handleUpdateTargetName = async (id: number, newName: string) => {
    await handleUpdateTargetField(id, { name: newName });
    setEditingTargetId(null);
  };

  const handleDeleteTarget = async (id: number) => {
    if (!confirm('このコンタクト先を削除しますか？紐づく履歴もすべて消去されます。')) return;
    await supabase.from('contact_targets').delete().eq('id', id);
    setTargets(targets.filter(t => t.id !== id));
    if (activeTarget?.id === id) setActiveTarget(null);
  };

  const executeMerge = async () => {
    if (!mergeData || !mergeData.to) return;
    const { from, to } = mergeData;
    await supabase.from('contact_records').update({ target_id: to }).eq('target_id', from);
    const { data: linkedRecs } = await supabase.from('contact_records').select('id, linked_target_ids').contains('linked_target_ids', [from]);
    if (linkedRecs) {
      for (const rec of linkedRecs) {
        const newLinked = Array.from(new Set(rec.linked_target_ids.map((id: number) => id === from ? to : id)));
        await supabase.from('contact_records').update({ linked_target_ids: newLinked }).eq('id', rec.id);
      }
    }
    await supabase.from('contact_targets').delete().eq('id', from);
    setMergeData(null);
    setMenuTargetId(null);
    if (activeTarget?.id === from) setActiveTarget(targets.find(t => t.id === to) || null);
    fetchTargets();
  };

  const individualTargets = targets.filter(t => t.category === '個人');
  const suggestions = attendeeSearchText 
    ? individualTargets.filter(t => t.name.toLowerCase().includes(attendeeSearchText.toLowerCase())) 
    : individualTargets;
  const hasExactMatch = individualTargets.some(t => t.name === attendeeSearchText);

  const handleAddAttendee = (name: string) => {
    if (!name.trim()) return;
    if (!targetAttendees.includes(name.trim())) {
      setTargetAttendees([...targetAttendees, name.trim()]);
    }
    setAttendeeSearchText('');
    setShowSuggestions(false);
    setTimeout(() => attendeeInputRef.current?.focus(), 0);
  };

  const handleAttendeeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Tab') {
      if (attendeeSearchText.trim() && suggestions.length > 0) {
        e.preventDefault();
        handleAddAttendee(suggestions[0].name);
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (attendeeSearchText.trim()) handleAddAttendee(attendeeSearchText);
    }
  };

  const jycSuggestions = jycSearchText
    ? jycMembers.filter(m => m.name.toLowerCase().includes(jycSearchText.toLowerCase()))
    : jycMembers;
  
  const handleAddJycAttendee = (name: string) => {
    if (!name.trim()) return;
    const isValidMember = jycMembers.some(m => m.name === name.trim());
    if (!isValidMember) {
      alert('ポータルに登録されているメンバーのみ追加できます。');
      return;
    }
    
    if (!jycAttendees.includes(name.trim())) {
      setJycAttendees([...jycAttendees, name.trim()]);
    }
    setJycSearchText('');
    setShowJycSuggestions(false);
    setTimeout(() => jycInputRef.current?.focus(), 0);
  };

  const handleJycKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Tab') {
      if (jycSearchText.trim() && jycSuggestions.length > 0) {
        e.preventDefault();
        handleAddJycAttendee(jycSuggestions[0].name);
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (jycSearchText.trim() && jycSuggestions.length > 0) {
        handleAddJycAttendee(jycSuggestions[0].name);
      }
    }
  };

  const handleAddDocUrl = () => {
    const current = formData.document_urls || [];
    setFormData({ ...formData, document_urls: [...current, ''] });
  };
  const handleUpdateDocUrl = (index: number, value: string) => {
    const current = [...(formData.document_urls || [])];
    current[index] = value;
    setFormData({ ...formData, document_urls: current });
  };
  const handleRemoveDocUrl = (index: number) => {
    const current = [...(formData.document_urls || [])];
    current.splice(index, 1);
    setFormData({ ...formData, document_urls: current });
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTarget) return;
    if (!user && !currentAuthorName.trim()) { alert('未ログインの場合は作業者名を入力してください'); return; }

    try {
      let linkedIds: number[] = [];
      for (const name of targetAttendees) {
        const existing = targets.find(t => t.category === '個人' && t.name === name);
        if (existing) linkedIds.push(existing.id);
        else {
          const { data: newTarget, error: targetError } = await supabase.from('contact_targets').insert([{ category: '個人', name }]).select().single();
          if (targetError) { alert('❌ [個人ページ作成エラー] \n' + targetError.message); return; }
          if (newTarget) {
            linkedIds.push(newTarget.id);
            setTargets(prev => [...prev, newTarget]);
          }
        }
      }

      const filteredUrls = (formData.document_urls || []).filter(url => url.trim() !== '');

      const payload = {
        ...formData,
        document_urls: filteredUrls,
        target_id: activeTarget.id,
        target_attendees: targetAttendees,
        jyc_attendees: jycAttendees, 
        linked_target_ids: linkedIds,
        author_name: currentAuthorName,
      };

      if ('document_url' in payload) {
        delete (payload as any).document_url;
      }

      if (formData.id) {
        const { error } = await supabase.from('contact_records').update(payload).eq('id', formData.id);
        if (error) { alert('❌ [データ更新エラー] \n' + error.message); return; }
      } else {
        const { error } = await supabase.from('contact_records').insert([payload]);
        if (error) { alert('❌ [データ保存エラー] \n' + error.message); return; }
      }
      
      setIsFormOpen(false);
      fetchRecords(activeTarget.id);
    } catch (err: any) { alert('❌ [予期せぬエラー] \n' + err.message); }
  };

  const handleDeleteRecord = async (id: number) => {
    if (!confirm('この活動記録を削除しますか？')) return;
    await supabase.from('contact_records').delete().eq('id', id);
    setRecords(records.filter(r => r.id !== id));
    if (searchQuery) setSearchResults(searchResults.filter(r => r.id !== id));
  };

  const openForm = (record?: ContactRecord) => {
    if (record) {
      setFormData(record);
      setTargetAttendees(record.target_attendees || []);
      
      // ★ 配列やJSON形式から純粋な文字列配列に変換する安全な処理
      let parsedJycAttendees: string[] = [];
      try {
        if (Array.isArray(record.jyc_attendees)) {
          parsedJycAttendees = record.jyc_attendees.map(item => String(item).replace(/[\[\]"]/g, '').trim());
        } else if (typeof record.jyc_attendees === 'string') {
          // '["名前"]' のような文字列だった場合、記号を消してカンマで分ける
          parsedJycAttendees = record.jyc_attendees.replace(/[\[\]"]/g, '').split(',').map(s => s.trim()).filter(s => s);
        }
      } catch(e) {
        parsedJycAttendees = [];
      }
      setJycAttendees(parsedJycAttendees);
      
    } else {
      setFormData({ date: new Date().toISOString().split('T')[0], title: '', content: '', document_urls: [], minutes_url: '', hp_article_url: '' });
      setTargetAttendees([]);
      setJycAttendees([]);
    }
    setAttendeeSearchText('');
    setJycSearchText('');
    setIsFormOpen(true);
  };

  const [dragId, setDragId] = useState<number | null>(null);
  const handleDrop = async (dropId: number, category: string) => {
    if (!dragId || dragId === dropId) return;
    const group = targets.filter(t => t.category === category).sort((a,b) => a.sort_order - b.sort_order);
    const dragIdx = group.findIndex(t => t.id === dragId);
    const dropIdx = group.findIndex(t => t.id === dropId);
    
    const newGroup = [...group];
    const [removed] = newGroup.splice(dragIdx, 1);
    newGroup.splice(dropIdx, 0, removed);
    
    setTargets(targets.map(t => {
      const match = newGroup.find(ng => ng.id === t.id);
      return match ? { ...t, sort_order: newGroup.indexOf(match) } : t;
    }));
    
    for (let i = 0; i < newGroup.length; i++) {
      await supabase.from('contact_targets').update({ sort_order: i }).eq('id', newGroup[i].id);
    }
  };

  // ★ 追加: 名前クリック時の処理
  const handleJycMemberClick = async (name: string) => {
    setIsMemberLoading(true);
    // Membersにキャッシュがあればそれを使う、なければ空表示
    const member = jycMembers.find(m => m.name === name);
    if (member) {
      setSelectedJycMember(member);
    } else {
      setSelectedJycMember({ id: 'dummy', name: name }); // 未登録メンバーの場合の保険
    }
    setIsMemberLoading(false);
  };

  const renderTargetItem = (target: Target, cat: string) => (
    <li 
      key={target.id}
      ref={el => {
        targetItemRefs.current[target.id] = el;
      }}
      draggable={cat !== '個人'}
      onDragStart={() => cat !== '個人' && setDragId(target.id)}
      onDragOver={(e) => cat !== '個人' && e.preventDefault()}
      onDrop={() => cat !== '個人' && handleDrop(target.id, cat)}
      className={`group relative flex items-center justify-between p-2 rounded cursor-pointer transition ${activeTarget?.id === target.id && !searchQuery ? 'bg-blue-50 text-blue-700 font-bold' : 'hover:bg-gray-100 text-gray-700'}`}
    >
      {editingTargetId === target.id ? (
        <input 
          type="text" defaultValue={target.name} autoFocus
          onBlur={(e) => handleUpdateTargetName(target.id, e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') handleUpdateTargetName(target.id, e.currentTarget.value);
          }}
          className="w-full border p-1 text-sm rounded outline-none"
        />
      ) : (
        <span 
          onClick={() => { 
            setActiveTarget(target); 
            setSearchQuery(''); 
            setIsMobileSidebarOpen(false);
          }} 
          className="flex-1 truncate text-sm py-1"
        >
          {target.name}
        </span>
      )}

      <div className="relative">
        <button onClick={(e) => { e.stopPropagation(); setMenuTargetId(menuTargetId === target.id ? null : target.id); }} className="p-1 opacity-0 md:opacity-100 group-hover:opacity-100 hover:bg-gray-200 rounded">
          <MoreVertical className="w-4 h-4 text-gray-500" />
        </button>
        
        {menuTargetId === target.id && (
          <div className="absolute right-0 mt-1 w-36 bg-white border rounded shadow-lg z-20 py-1" onMouseLeave={() => setMenuTargetId(null)}>
            <button onClick={() => { setEditingTargetId(target.id); setMenuTargetId(null); }} className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50 text-gray-700 flex items-center gap-2"><Edit2 className="w-3 h-3"/> 名前を変更</button>
            <button onClick={() => { setMergeData({ from: target.id, to: null }); setMenuTargetId(null); }} className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50 text-blue-600 flex items-center gap-2"><GitMerge className="w-3 h-3"/> 他へ統合</button>
            <button onClick={() => { handleDeleteTarget(target.id); setMenuTargetId(null); }} className="w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50 text-red-600 flex items-center gap-2"><Trash2 className="w-3 h-3"/> 削除</button>
          </div>
        )}
      </div>
    </li>
  );

  const renderRecordCard = (record: ContactRecord, isSearchResult = false) => {
    const targetInfo = targets.find(t => t.id === record.target_id);
    
    // ★ 表示用のクリーンアップ処理（["名前"]のようなものを綺麗にする）
    let jycAttendeesList: string[] = [];
    try {
      if (Array.isArray(record.jyc_attendees)) {
        jycAttendeesList = record.jyc_attendees.map(item => String(item).replace(/[\[\]"]/g, '').trim());
      } else if (typeof record.jyc_attendees === 'string') {
        jycAttendeesList = record.jyc_attendees.replace(/[\[\]"]/g, '').split(',').map(s => s.trim()).filter(s => s);
      }
    } catch(e) {
      jycAttendeesList = [];
    }

    return (
      <div key={record.id} className="relative pl-6 md:pl-8 group">
        <div className="absolute w-4 h-4 bg-blue-300 rounded-full border-[3px] border-gray-50 -left-[9px] top-1.5 z-10"></div>
        
        <div className="bg-white p-4 md:p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition">
          <div className="flex justify-between items-start mb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs md:text-sm font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded">{record.date}</span>
              
              {isSearchResult && targetInfo && (
                <span 
                  onClick={() => selectTargetAndReveal(targetInfo)}
                  className="text-[10px] md:text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 border px-2 py-1 rounded cursor-pointer transition flex items-center gap-1"
                >
                  {targetInfo.category === '個人' ? <User className="w-3 h-3"/> : <Building2 className="w-3 h-3"/>}
                  <span className="truncate max-w-[100px] md:max-w-none">{targetInfo.name}</span>
                </span>
              )}
            </div>

            <div className="flex gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition">
              <button onClick={() => { setActiveTarget(targetInfo || null); openForm(record); }} className="p-1.5 md:p-1 hover:bg-gray-100 rounded text-gray-400"><Edit2 className="w-4 h-4"/></button>
              <button onClick={() => handleDeleteRecord(record.id)} className="p-1.5 md:p-1 hover:bg-red-50 rounded text-red-400"><Trash2 className="w-4 h-4"/></button>
            </div>
          </div>
          
          <h3 className="font-bold text-gray-800 text-base md:text-lg mb-3 leading-snug">{record.title}</h3>
          {record.content && <p className="text-gray-600 text-sm whitespace-pre-wrap leading-relaxed mb-4">{record.content}</p>}

          <div className="bg-gray-50 p-3 rounded-lg text-xs space-y-3 mb-4 border border-gray-100">
            <div className="flex items-start gap-2">
              <span className="font-bold text-gray-500 w-16 shrink-0 mt-0.5">先方出席:</span>
              <div className="flex flex-wrap gap-1">
                {record.target_attendees?.map((a, i) => <span key={i} className="bg-white border border-gray-200 text-gray-700 px-2 py-0.5 rounded-md shadow-sm font-medium">{a}</span>)}
                {(!record.target_attendees || record.target_attendees.length === 0) && <span className="text-gray-400 mt-0.5">記載なし</span>}
              </div>
            </div>
            
            <div className="flex items-start gap-2 border-t border-gray-200 pt-2">
              <span className="font-bold text-gray-500 w-16 shrink-0 mt-0.5">JYC出席:</span>
              <div className="flex flex-wrap gap-1">
                {jycAttendeesList.length > 0 ? (
                  jycAttendeesList.map((a, i) => (
                    // ★ クリックできるようにボタン化
                    <button 
                      key={i} 
                      onClick={() => handleJycMemberClick(a)}
                      className="bg-blue-50 hover:bg-blue-100 border border-blue-100 text-blue-700 px-2 py-0.5 rounded-md shadow-sm font-bold transition flex items-center gap-1"
                    >
                      <User className="w-3 h-3" /> {a}
                    </button>
                  ))
                ) : (
                  <span className="text-gray-400 mt-0.5">記載なし</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-3 text-sm flex-wrap">
            {record.document_urls && record.document_urls.length > 0 && record.document_urls.map((url, idx) => (
              <a key={idx} href={url} target="_blank" className="flex items-center gap-1 text-blue-600 hover:underline bg-blue-50 px-2 py-1 rounded md:bg-transparent md:p-0 md:rounded-none">
                <FileText className="w-3.5 h-3.5" /> 資料 {record.document_urls.length > 1 ? idx + 1 : ''}
              </a>
            ))}
            {record.minutes_url && <a href={record.minutes_url} target="_blank" className="flex items-center gap-1 text-green-600 hover:underline bg-green-50 px-2 py-1 rounded md:bg-transparent md:p-0 md:rounded-none"><LinkIcon className="w-3.5 h-3.5" /> 議事録</a>}
            
            {record.hp_article_url && (
              <a href={record.hp_article_url} target="_blank" className="flex items-center gap-1 text-orange-600 hover:underline bg-orange-50 px-2 py-1 rounded md:bg-transparent md:p-0 md:rounded-none">
                <Globe className="w-3.5 h-3.5" /> HP記事
              </a>
            )}
          </div>
          <div className="text-right mt-3 text-xs text-gray-400">記録者: {record.author_name}</div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-[calc(100dvh-64px)] md:h-[calc(100vh-61px)] bg-gray-50 text-gray-800 relative overflow-hidden">
      
      {/* スマホ用 サイドバー背景 */}
      {isMobileSidebarOpen && (
        <div 
          className="md:hidden absolute inset-0 bg-black/40 z-40 backdrop-blur-sm transition-opacity"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* 左サイドバー */}
      <aside className={`absolute md:relative inset-y-0 left-0 z-50 w-72 bg-white border-r flex flex-col transition-transform duration-300 ease-in-out shadow-xl md:shadow-none ${isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="p-4 border-b bg-gray-50 space-y-3 sticky top-0 z-10 flex flex-col justify-between h-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-gray-500" />
              <h2 className="font-bold text-gray-700">コンタクト先リスト</h2>
            </div>
            {/* 閉じるボタン */}
            <button className="md:hidden p-1 text-gray-400 hover:bg-gray-200 rounded" onClick={() => setIsMobileSidebarOpen(false)}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-gray-400" />
            <input 
              type="text" 
              placeholder="履歴・名前から検索..." 
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                if (e.target.value.trim() !== '') setIsMobileSidebarOpen(false);
              }}
              className="w-full pl-8 pr-3 py-2 border rounded-md text-sm outline-none focus:border-blue-500 shadow-sm"
            />
          </div>
        </div>
        
        <div className="p-3 overflow-y-auto flex-1 pb-20">
          {CATEGORIES.map(cat => {
            const catTargets = targets.filter(t => t.category === cat);
            return (
              <div key={cat} className="mb-2">
                <div className="flex items-center justify-between group mb-1 cursor-pointer" onClick={() => toggleCategory(cat)}>
                  <h3 className="text-sm font-bold text-gray-600 flex items-center gap-1 hover:text-gray-800 transition py-1">
                    {openCategories[cat] ? <ChevronDown className="w-4 h-4 text-gray-400"/> : <ChevronRight className="w-4 h-4 text-gray-400"/>}
                    {cat === '個人' ? <User className="w-4 h-4"/> : <MapPin className="w-4 h-4"/>} {cat}
                  </h3>
                  <button onClick={(e) => { e.stopPropagation(); handleAddTarget(cat); }} className="text-gray-400 hover:text-blue-600 opacity-100 md:opacity-0 group-hover:opacity-100 transition p-1.5"><Plus className="w-4 h-4" /></button>
                </div>
                
                {openCategories[cat] && (
                  cat === '地方' ? (
                    <div className="space-y-2 mt-1 pl-2 mb-4">
                      {Array.from(new Set(catTargets.map(t => t.region || 'その他'))).map(region => {
                        const rTargets = catTargets.filter(t => (t.region || 'その他') === region);
                        return (
                          <div key={region}>
                            <div className="flex items-center text-xs font-bold text-gray-500 mb-1 cursor-pointer hover:text-gray-700 py-1" onClick={() => toggleRegion(region)}>
                              {openRegions[region] ? <ChevronDown className="w-3 h-3 mr-1" /> : <ChevronRight className="w-3 h-3 mr-1" />}
                              {region}
                            </div>
                            {openRegions[region] && (
                              <ul className="border-l-2 border-gray-200 ml-1.5 pl-2 space-y-1 mt-1">
                                {sortTargetsForCategory(cat, rTargets).map(t => renderTargetItem(t, cat))}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <ul className="space-y-1 pl-4 mb-4">
                      {sortTargetsForCategory(cat, catTargets).map(t => renderTargetItem(t, cat))}
                    </ul>
                  )
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* メインエリア */}
      <main className="flex-1 flex flex-col bg-gray-50 relative overflow-hidden w-full">
        {searchQuery.trim() ? (
          <>
            <div className="bg-white border-b p-4 md:p-6 flex justify-between items-center shadow-sm z-10 gap-3">
              <div className="flex items-center gap-3 md:gap-0">
                <button className="md:hidden p-2 bg-gray-100 rounded-md text-gray-600 hover:bg-gray-200 transition shrink-0 flex items-center gap-1.5" onClick={() => setIsMobileSidebarOpen(true)}>
                  <PanelLeft className="w-5 h-5" />
                </button>
                <div>
                  <span className="text-xs font-bold text-gray-400 mb-0.5 md:mb-1 flex items-center gap-1"><Search className="w-3 h-3"/> 横断検索結果</span>
                  <h2 className="text-lg md:text-2xl font-bold text-gray-800 line-clamp-1">「{searchQuery}」<span className="text-gray-500 text-sm md:text-lg font-normal"> の関連履歴</span></h2>
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 md:p-8">
              <div className="max-w-3xl mx-auto space-y-6">
                {searchMatchedTargets.length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <p className="text-xs font-bold text-gray-500 mb-3 flex items-center gap-1"><User className="w-3.5 h-3.5"/> 名前が一致するコンタクト先</p>
                    <div className="flex flex-wrap gap-2">
                      {searchMatchedTargets.map(t => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => selectTargetAndReveal(t)}
                          className="text-sm font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-100 px-3 py-1.5 rounded-lg transition"
                        >
                          [{t.category}] {t.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {searchResults.length === 0 && searchMatchedTargets.length === 0 ? (
                  <div className="text-center py-20 text-gray-400"><Search className="w-16 h-16 mx-auto mb-4 text-gray-200" /><p>一致する履歴がありません。</p></div>
                ) : searchResults.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-6">上のコンタクト先を選ぶと履歴を表示できます。</p>
                ) : (
                  <div className="relative border-l-2 border-blue-100 ml-3 md:ml-6 space-y-6 md:space-y-8 pb-8">
                    {searchResults.map(r => renderRecordCard(r, true))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : activeTarget ? (
          <>
            <div className="bg-white border-b p-4 md:p-6 flex justify-between items-center shadow-sm z-10 gap-2 md:gap-4">
              <div className="flex items-center gap-3 md:gap-0 min-w-0">
                <button className="md:hidden p-2 bg-blue-50 rounded-md text-blue-600 hover:bg-blue-100 transition shrink-0 flex items-center gap-1" onClick={() => setIsMobileSidebarOpen(true)}>
                  <PanelLeft className="w-5 h-5" /> <span className="text-xs font-bold">リスト</span>
                </button>
                <div className="min-w-0">
                  <span className="text-[10px] md:text-xs font-bold text-gray-400 mb-0.5 md:mb-1 block">{activeTarget.category}</span>
                  <h2 className="text-lg md:text-2xl font-bold text-gray-800 truncate leading-tight">
                    {activeTarget.name} <span className="hidden md:inline text-gray-500 text-lg font-normal">とのコンタクト履歴</span>
                  </h2>
                </div>
              </div>
              <button onClick={() => openForm()} className="bg-blue-600 text-white px-3 md:px-5 py-2 rounded-md font-bold text-xs md:text-sm hover:bg-blue-700 flex items-center gap-1.5 shadow-sm shrink-0">
                <Plus className="w-4 h-4" /> <span className="hidden md:inline">新規記録を追加</span><span className="md:hidden">追加</span>
              </button>
            </div>

            {activeTarget.category === '個人' && (
              <div className="bg-white border-b px-4 md:px-8 py-4 md:py-5 shadow-sm">
                <div className="max-w-3xl mx-auto">
                  <p className="text-xs font-bold text-gray-500 mb-3 flex items-center gap-1"><User className="w-3.5 h-3.5"/> 個人情報（リストの並び順にも利用）</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <PersonalInfoField
                      label="ふりがな（任意）"
                      value={activeTarget.furigana || ''}
                      placeholder="やまだ たろう"
                      onSave={v => handleUpdateTargetField(activeTarget.id, { furigana: v || null })}
                    />
                    <PersonalInfoField
                      label="所属団体"
                      value={activeTarget.political_party || ''}
                      placeholder="例: ○○党"
                      onSave={v => handleUpdateTargetField(activeTarget.id, { political_party: v || null })}
                    />
                    <PersonalInfoField
                      label="今の関係性"
                      value={activeTarget.relationship || ''}
                      placeholder="例: 定期的に意見交換"
                      onSave={v => handleUpdateTargetField(activeTarget.id, { relationship: v || null })}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 md:p-8">
              <div className="max-w-3xl mx-auto">
                {records.length === 0 ? (
                  <div className="text-center py-20 text-gray-400"><FileText className="w-16 h-16 mx-auto mb-4 text-gray-200" /><p>まだ履歴がありません。<br/>新規記録を追加して活動を記録しましょう。</p></div>
                ) : (
                  <div className="relative border-l-2 border-blue-100 ml-3 md:ml-6 space-y-6 md:space-y-8 pb-8">
                    {records.map(r => renderRecordCard(r, false))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col bg-white md:bg-gray-50">
            <div className="md:hidden bg-white border-b p-4 flex items-center gap-3 shadow-sm z-10">
              <button className="p-2 bg-blue-50 rounded-md text-blue-600 hover:bg-blue-100 transition flex items-center gap-1" onClick={() => setIsMobileSidebarOpen(true)}>
                <PanelLeft className="w-5 h-5" /> <span className="text-xs font-bold">リスト</span>
              </button>
              <h2 className="font-bold text-gray-800">コンタクト管理</h2>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-8 text-center">
              <Building2 className="w-16 h-16 mb-4 text-gray-200"/>
              <p className="hidden md:block">左のメニューからコンタクト先を選択するか、上部の検索窓から履歴を検索してください</p>
              <p className="md:hidden">左上の「リスト」ボタンから<br/>コンタクト先を選択してください</p>
            </div>
          </div>
        )}
      </main>

      {/* フォーム */}
      {isFormOpen && (
        <div className="absolute inset-y-0 right-0 w-full md:w-[500px] bg-white shadow-2xl border-l flex flex-col z-50 animate-in slide-in-from-right">
          <div className="flex justify-between items-center p-4 md:p-5 border-b bg-gray-50">
            <h3 className="font-bold text-lg text-gray-800">{formData.id ? '記録を編集' : '新規記録を追加'}</h3>
            <button onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:bg-gray-200 p-1.5 rounded-full bg-white md:bg-transparent"><X className="w-5 h-5"/></button>
          </div>
          
          <form onSubmit={handleSaveRecord} className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5 pb-24">
            {!user && (
              <div>
                <label className="block text-xs font-bold text-red-500 mb-1">あなたの名前（未ログインのため必須）</label>
                <input required type="text" value={currentAuthorName} onChange={e => setCurrentAuthorName(e.target.value)} className="w-full border-red-200 bg-red-50 p-2 rounded text-sm outline-none" placeholder="例: 山田 太郎" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div><label className="block text-xs font-bold text-gray-500 mb-1">実施日</label><input type="date" required value={formData.date || ''} onChange={e => setFormData({...formData, date: e.target.value})} className="w-full border p-2 rounded text-sm outline-none" /></div>
            </div>
            <div><label className="block text-xs font-bold text-gray-500 mb-1">件名 / トピック</label><input type="text" required placeholder="例: こども家庭庁 ヒアリング、意見交換など" value={formData.title || ''} onChange={e => setFormData({...formData, title: e.target.value})} className="w-full border p-2 rounded text-sm outline-none" /></div>
            
            {/* 相手方出席者 */}
            <div className="relative">
              <label className="block text-xs font-bold text-blue-600 mb-1 flex items-center gap-1"><User className="w-3 h-3"/> 相手方出席者（Tabキーで自動入力）</label>
              <div className="w-full border rounded p-2 bg-white flex flex-wrap gap-2 items-center focus-within:border-blue-400 min-h-[42px]">
                {targetAttendees.map(attendee => (
                  <span key={attendee} className="bg-blue-100 text-blue-700 px-2 py-1 rounded-md text-xs font-bold flex items-center gap-1 shadow-sm">
                    {attendee} <button type="button" onClick={() => setTargetAttendees(targetAttendees.filter(a => a !== attendee))} className="hover:text-red-500"><X className="w-3 h-3"/></button>
                  </span>
                ))}
                <input 
                  type="text" 
                  ref={attendeeInputRef}
                  value={attendeeSearchText} 
                  onChange={e => {
                    setAttendeeSearchText(e.target.value);
                    setShowSuggestions(true);
                  }} 
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)} 
                  onKeyDown={handleAttendeeKeyDown} 
                  placeholder={targetAttendees.length === 0 ? "名前を入力..." : ""} 
                  className="flex-1 outline-none text-sm bg-transparent min-w-[120px]" 
                />
              </div>

              {showSuggestions && (attendeeSearchText || suggestions.length > 0) && (
                <div className="absolute z-10 w-full mt-1 bg-white border rounded-md shadow-xl max-h-48 overflow-y-auto">
                  <ul className="py-1">
                    {suggestions.map(t => (
                      <li key={t.id} onClick={() => handleAddAttendee(t.name)} className="px-3 py-2 hover:bg-blue-50 text-sm cursor-pointer flex items-center gap-2 text-gray-700">
                        <User className="w-3 h-3 text-gray-400"/> {t.name}
                      </li>
                    ))}
                    {attendeeSearchText.trim() && !hasExactMatch && (
                      <li onClick={() => handleAddAttendee(attendeeSearchText)} className="px-3 py-2 hover:bg-blue-50 text-sm cursor-pointer text-blue-600 font-bold flex items-center gap-2 border-t">
                        <Plus className="w-3 h-3"/> 「{attendeeSearchText}」を新しく登録する
                      </li>
                    )}
                  </ul>
                </div>
              )}
              <p className="text-[10px] text-gray-400 mt-1">※Tabキーを押すと最上位の候補が決定されます。新しい人を追加する場合はそのままEnterを押してください。</p>
            </div>

            {/* JYC側出席者 (新しいUI) */}
            <div className="relative">
              <label className="block text-xs font-bold text-gray-500 mb-1 flex items-center gap-1"><User className="w-3 h-3"/> JYC側出席者（登録メンバーから検索）</label>
              <div className="w-full border rounded p-2 bg-white flex flex-wrap gap-2 items-center focus-within:border-gray-400 min-h-[42px]">
                {jycAttendees.map(attendee => (
                  <span key={attendee} className="bg-gray-100 text-gray-700 px-2 py-1 rounded-md text-xs font-bold flex items-center gap-1 shadow-sm border border-gray-200">
                    {attendee} <button type="button" onClick={() => setJycAttendees(jycAttendees.filter(a => a !== attendee))} className="hover:text-red-500"><X className="w-3 h-3"/></button>
                  </span>
                ))}
                <input 
                  type="text" 
                  ref={jycInputRef}
                  value={jycSearchText} 
                  onChange={e => {
                    setJycSearchText(e.target.value);
                    setShowJycSuggestions(true);
                  }} 
                  onFocus={() => setShowJycSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowJycSuggestions(false), 200)} 
                  onKeyDown={handleJycKeyDown} 
                  placeholder={jycAttendees.length === 0 ? "メンバー名を入力..." : ""} 
                  className="flex-1 outline-none text-sm bg-transparent min-w-[120px]" 
                />
              </div>

              {showJycSuggestions && jycSearchText && (
                <div className="absolute z-10 w-full mt-1 bg-white border rounded-md shadow-xl max-h-48 overflow-y-auto">
                  <ul className="py-1">
                    {jycSuggestions.length > 0 ? (
                      jycSuggestions.map(m => (
                        <li key={m.id} onClick={() => handleAddJycAttendee(m.name)} className="px-3 py-2 hover:bg-gray-50 text-sm cursor-pointer flex items-center gap-2 text-gray-700 font-bold">
                          <User className="w-3 h-3 text-gray-400"/> {m.name}
                        </li>
                      ))
                    ) : (
                      <li className="px-3 py-3 text-xs text-gray-400 text-center">一致するメンバーが見つかりません</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            
            <div><label className="block text-xs font-bold text-gray-500 mb-1">議事録・交渉メモ (任意)</label><textarea rows={6} placeholder="どのような内容が話されたか、手応えはどうだったか..." value={formData.content || ''} onChange={e => setFormData({...formData, content: e.target.value})} className="w-full border p-2 rounded text-sm outline-none resize-none" /></div>
            
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">資料URL (任意・複数可)</label>
                {(formData.document_urls || []).map((url, i) => (
                  <div key={i} className="flex gap-2 mb-2">
                    <input 
                      type="url" 
                      value={url} 
                      onChange={e => handleUpdateDocUrl(i, e.target.value)} 
                      className="flex-1 border p-2 rounded text-sm outline-none" 
                      placeholder="https://..." 
                    />
                    <button type="button" onClick={() => handleRemoveDocUrl(i)} className="p-2 text-red-400 hover:bg-red-50 rounded transition"><X className="w-4 h-4"/></button>
                  </div>
                ))}
                <button type="button" onClick={handleAddDocUrl} className="text-xs font-bold text-blue-600 flex items-center gap-1 hover:bg-blue-50 px-2 py-1 rounded transition">
                  <Plus className="w-3 h-3"/> 資料URLを追加
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">議事録URL (任意)</label>
                <input type="url" value={formData.minutes_url || ''} onChange={e => setFormData({...formData, minutes_url: e.target.value})} className="w-full border p-2 rounded text-sm outline-none" />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">HP記事URL (任意)</label>
                <input type="url" value={formData.hp_article_url || ''} onChange={e => setFormData({...formData, hp_article_url: e.target.value})} className="w-full border p-2 rounded text-sm outline-none" placeholder="https://..." />
              </div>
            </div>

            <div className="pt-4 mt-auto"><button type="submit" className="w-full bg-blue-600 text-white font-bold py-3 rounded-md hover:bg-blue-700 transition">保存する</button></div>
          </form>
        </div>
      )}

      {/* 統合用モーダル */}
      {mergeData && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] backdrop-blur-sm p-4">
          <div className="bg-white p-6 rounded-xl w-full max-w-[400px] shadow-2xl">
            <h3 className="font-bold text-lg mb-2 flex items-center gap-2"><GitMerge className="w-5 h-5 text-blue-600"/> コンタクト先の統合</h3>
            <p className="text-xs text-gray-500 mb-5 leading-relaxed">
              選択中のコンタクト先の<strong className="text-red-500">すべての履歴</strong>を、別のコンタクト先に移動させます。<br/>移動後、元の項目は自動的に削除されます。
            </p>
            <div className="mb-6">
              <label className="block text-xs font-bold text-gray-500 mb-1">統合先（残す方）を選択</label>
              {mergeData.to != null && (() => {
                const picked = targets.find(t => t.id === mergeData.to);
                if (!picked) return null;
                return (
                  <div className="mb-2 text-sm font-bold text-blue-700 bg-blue-50 border border-blue-100 px-3 py-2 rounded flex justify-between items-center gap-2">
                    <span className="truncate">[{picked.category}] {picked.name}</span>
                    <button
                      type="button"
                      onClick={() => setMergeData({ ...mergeData, to: null })}
                      className="shrink-0 p-1 hover:bg-blue-100 rounded text-blue-600"
                      aria-label="選択を解除"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
              })()}
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={mergeSearchText}
                  onChange={e => {
                    setMergeSearchText(e.target.value);
                    setShowMergeSuggestions(true);
                  }}
                  onFocus={() => setShowMergeSuggestions(true)}
                  onBlur={() => window.setTimeout(() => setShowMergeSuggestions(false), 150)}
                  placeholder="名前・ふりがなで検索..."
                  className="w-full pl-8 pr-3 py-2 border rounded outline-none text-sm text-gray-700 bg-gray-50 focus:bg-white focus:border-blue-500"
                />
                {showMergeSuggestions && (
                  <ul className="absolute z-10 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border rounded-md shadow-lg py-1">
                    {!mergeSearchText.trim() ? (
                      <li className="px-3 py-2 text-xs text-gray-400">名前またはふりがなを入力してください</li>
                    ) : mergeCandidates.length === 0 ? (
                      <li className="px-3 py-2 text-xs text-gray-400">一致するコンタクト先がありません</li>
                    ) : (
                      mergeCandidates.slice(0, 40).map(t => (
                        <li
                          key={t.id}
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => {
                            setMergeData({ ...mergeData, to: t.id });
                            setMergeSearchText('');
                            setShowMergeSuggestions(false);
                          }}
                          className="px-3 py-2 text-sm cursor-pointer hover:bg-blue-50 text-gray-700"
                        >
                          <span className="text-xs text-gray-400 font-bold mr-1">[{t.category}]</span>
                          {t.name}
                          {t.furigana ? <span className="text-xs text-gray-400 ml-1">({t.furigana})</span> : null}
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => setMergeData(null)} className="px-4 py-2 text-sm font-bold text-gray-500 hover:bg-gray-100 rounded">キャンセル</button>
              <button onClick={executeMerge} disabled={!mergeData.to} className="px-4 py-2 text-sm font-bold bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">統合を実行</button>
            </div>
          </div>
        </div>
      )}

      {/* ★ 追加: メンバー詳細ポップアップ */}
      {selectedJycMember && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[100] backdrop-blur-sm p-4 animate-in fade-in" onClick={() => setSelectedJycMember(null)}>
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
            <div className="relative h-24 bg-gray-100 flex items-center justify-center border-b">
              {selectedJycMember.photo_url ? (
                <img src={selectedJycMember.photo_url} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80 blur-sm" />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-r from-blue-100 to-indigo-50" />
              )}
              <button onClick={() => setSelectedJycMember(null)} className="absolute top-3 right-3 bg-white/50 hover:bg-white text-gray-700 p-1.5 rounded-full transition shadow-sm z-10"><X className="w-4 h-4"/></button>
              
              <div className="absolute -bottom-10 border-4 border-white rounded-full bg-white shadow-md">
                {selectedJycMember.photo_url ? (
                  <img src={selectedJycMember.photo_url} alt={selectedJycMember.name} className="w-20 h-20 rounded-full object-cover" />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-gray-100 flex items-center justify-center text-gray-400"><User className="w-10 h-10"/></div>
                )}
              </div>
            </div>
            
            <div className="pt-12 pb-6 px-6 text-center">
              <h3 className="text-xl font-bold text-gray-900">{selectedJycMember.name}</h3>
              {selectedJycMember.furigana && <p className="text-xs text-gray-500 mt-0.5">{selectedJycMember.furigana}</p>}
              
              <div className="flex items-center justify-center gap-2 mt-3 flex-wrap">
                {selectedJycMember.is_core_member && <span className="bg-yellow-100 text-yellow-800 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-0.5 border border-yellow-200"><Star className="w-3 h-3 fill-current"/> コアメンバー</span>}
                {selectedJycMember.attribute && <span className="bg-gray-100 text-gray-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-gray-200">{selectedJycMember.attribute}</span>}
                {selectedJycMember.prefecture && <span className="bg-gray-100 text-gray-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-gray-200">{selectedJycMember.prefecture}{selectedJycMember.city && ` ${selectedJycMember.city}`}</span>}
              </div>
              
              {!selectedJycMember.attribute && selectedJycMember.id !== 'dummy' && (
                <p className="text-xs text-gray-400 mt-4">プロフィール未設定、または読込中...</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
