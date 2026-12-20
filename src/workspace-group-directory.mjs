// Workspace group presentation only. The API remains the authorization boundary.
const idKey = value => String(value ?? '');
const byName = (a,b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, {sensitivity:'base'}) || idKey(a.id).localeCompare(idKey(b.id));
export function mayManageGroup(user, group) {
 return Boolean(!group?.system_role && ((user?.role === 'Manager' && group?.manager_manage_members === true) || (user?.role === 'Team Lead' && group?.lead_manage_members === true)));
}
export function groupDirectory(group, users = []) {
 const visible = group?.members_view === true;
 const ids = new Set(visible && Array.isArray(group.members) ? group.members.map(idKey) : []);
 const directory = new Map(users.map(user => [idKey(user.id),user]));
 const roster = [...ids].map(id => directory.get(id) || {id,name:'Member '+id}).sort(byName);
 const candidates = users.filter(user => user.active !== false && user.role === 'Regular' && !ids.has(idKey(user.id))).sort(byName);
 return {visible,roster,candidates};
}
