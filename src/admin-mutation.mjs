// Distinguish a rejected write from a confirmed write with a failed reload.
export async function completeAdminMutation(save, refresh) {
 try { await save(); }
 catch(error) { return {saved:false,refreshed:false,message:error?.message || 'Unable to save changes.'}; }
 try { await refresh(); }
 catch(error) { return {saved:true,refreshed:false,message:'Changes saved, but the displayed data could not be refreshed. Please refresh before making another change.'}; }
 return {saved:true,refreshed:true,message:'Changes saved successfully.'};
}
