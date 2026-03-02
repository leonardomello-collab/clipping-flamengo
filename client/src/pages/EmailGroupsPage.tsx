import { useEffect, useState } from 'react';
import { Plus, Trash2, Users, Mail, X, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import type { EmailGroup, EmailGroupMember } from '../types';

export default function EmailGroupsPage() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<EmailGroup[]>([]);
  const [members, setMembers] = useState<Record<string, EmailGroupMember[]>>({});
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberName, setNewMemberName] = useState('');

  const loadGroups = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('email_groups')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    setGroups(data ?? []);
  };

  const loadMembers = async (groupId: string) => {
    const { data } = await supabase
      .from('email_group_contacts')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false });
    setMembers((prev) => ({ ...prev, [groupId]: data ?? [] }));
  };

  useEffect(() => {
    loadGroups();
  }, [user]);

  useEffect(() => {
    if (selectedGroup) loadMembers(selectedGroup);
  }, [selectedGroup]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newGroupName.trim()) return;
    await supabase.from('email_groups').insert({
      name: newGroupName.trim(),
      description: newGroupDesc.trim(),
      user_id: user.id,
    });
    setNewGroupName('');
    setNewGroupDesc('');
    setShowNewGroup(false);
    loadGroups();
  };

  const handleDeleteGroup = async (id: string) => {
    await supabase.from('email_groups').delete().eq('id', id);
    if (selectedGroup === id) setSelectedGroup(null);
    loadGroups();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !newMemberEmail.trim()) return;
    await supabase.from('email_group_contacts').insert({
      group_id: selectedGroup,
      email: newMemberEmail.trim(),
      name: newMemberName.trim(),
    });
    setNewMemberEmail('');
    setNewMemberName('');
    loadMembers(selectedGroup);
  };

  const handleDeleteMember = async (memberId: string) => {
    if (!selectedGroup) return;
    await supabase.from('email_group_contacts').delete().eq('id', memberId);
    loadMembers(selectedGroup);
  };

  const selectedGroupData = groups.find((g) => g.id === selectedGroup);
  const currentMembers = selectedGroup ? (members[selectedGroup] ?? []) : [];

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Grupos de Email</h1>
          <p className="text-slate-500 mt-1 text-sm">Gerencie listas de distribuicao para envio segmentado</p>
        </div>
        <button
          onClick={() => setShowNewGroup(true)}
          className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 transition-colors text-sm font-medium"
        >
          <Plus size={16} />
          Novo Grupo
        </button>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-5 space-y-3">
          {showNewGroup && (
            <form onSubmit={handleCreateGroup} className="bg-white rounded-xl border border-sky-200 shadow-sm p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-800 text-sm">Novo Grupo</h3>
                <button type="button" onClick={() => setShowNewGroup(false)} className="text-slate-400 hover:text-slate-600">
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Nome do grupo"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                  required
                />
                <input
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Descricao (opcional)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 text-sm font-medium transition-colors"
                >
                  Criar Grupo
                </button>
              </div>
            </form>
          )}

          {groups.length === 0 && !showNewGroup && (
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-8 text-center">
              <Users size={32} className="mx-auto text-slate-300 mb-3" />
              <p className="text-sm text-slate-500">Nenhum grupo criado ainda</p>
            </div>
          )}

          {groups.map((group) => (
            <button
              key={group.id}
              onClick={() => setSelectedGroup(group.id)}
              className={`w-full text-left bg-white rounded-xl border shadow-sm p-4 transition-all hover:shadow-md ${
                selectedGroup === group.id ? 'border-sky-300 ring-1 ring-sky-200' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                    selectedGroup === group.id ? 'bg-sky-100' : 'bg-slate-100'
                  }`}>
                    <Users size={16} className={selectedGroup === group.id ? 'text-sky-600' : 'text-slate-500'} />
                  </div>
                  <div>
                    <p className="font-medium text-slate-800 text-sm">{group.name}</p>
                    {group.description && (
                      <p className="text-xs text-slate-400 mt-0.5">{group.description}</p>
                    )}
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); handleDeleteGroup(group.id); }}
                  className="text-slate-300 hover:text-red-500 transition-colors p-1"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </button>
          ))}
        </div>

        <div className="col-span-7">
          {selectedGroupData ? (
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm">
              <div className="p-5 border-b border-slate-100">
                <h2 className="font-semibold text-slate-800">{selectedGroupData.name}</h2>
                <p className="text-xs text-slate-500 mt-1">{currentMembers.length} membros</p>
              </div>

              <form onSubmit={handleAddMember} className="p-5 border-b border-slate-100 bg-slate-50/50">
                <div className="flex gap-2">
                  <input
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Nome"
                    className="w-32 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm"
                  />
                  <input
                    value={newMemberEmail}
                    onChange={(e) => setNewMemberEmail(e.target.value)}
                    placeholder="email@exemplo.com"
                    type="email"
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm"
                    required
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-500 text-sm font-medium transition-colors"
                  >
                    <UserPlus size={14} />
                    Adicionar
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-50">
                {currentMembers.length === 0 && (
                  <div className="p-8 text-center">
                    <Mail size={24} className="mx-auto text-slate-300 mb-2" />
                    <p className="text-sm text-slate-400">Nenhum membro neste grupo</p>
                  </div>
                )}
                {currentMembers.map((member) => (
                  <div key={member.id} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-xs font-semibold text-slate-500">
                        {(member.name || member.email).charAt(0).toUpperCase()}
                      </div>
                      <div>
                        {member.name && <p className="text-sm font-medium text-slate-700">{member.name}</p>}
                        <p className="text-xs text-slate-400">{member.email}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteMember(member.id)}
                      className="text-slate-300 hover:text-red-500 transition-colors p-1"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-12 text-center">
              <Users size={40} className="mx-auto text-slate-200 mb-3" />
              <p className="text-slate-400 text-sm">Selecione um grupo para gerenciar seus membros</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
