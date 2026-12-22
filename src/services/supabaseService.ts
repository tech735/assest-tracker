import { supabase } from '@/lib/supabase';
import { chunk, fetchAllPages, mapLimit } from '@/lib/paging';
import { Alert } from '@/types/alert';
import { Asset, AssetCategory, AssetCondition, AssetStatus, Assignment, DashboardStats, Employee, Location } from '@/types/asset';

// =====================================================
// MAPPING UTILITIES
// =====================================================

// Row shapes as returned by PostgREST (snake_case columns). Field types mirror the app types so the
// mappers stay one-to-one; nullable columns arrive as null and are passed through unchanged.
interface AssetRow {
    id: string;
    asset_tag: string;
    serial_number: string;
    name: string;
    brand: string;
    model: string;
    category: AssetCategory;
    status: AssetStatus;
    condition: AssetCondition;
    location: string;
    location_id: string;
    assigned_to?: string;
    assigned_to_id?: string;
    purchase_date?: string;
    vendor?: string;
    warranty_start?: string;
    warranty_end?: string;
    amc_start_date?: string;
    amc_end_date?: string;
    amc_contract_id?: string | null;
    warranty_contract_id?: string | null;
    purchase_invoice_id?: string | null;
    notes?: string;
    repair_vendor?: string;
    repair_est_return?: string;
    repair_notes?: string;
    lost_reference?: string;
    lost_notes?: string;
    created_at: string;
    updated_at: string;
}
interface EmployeeRow {
    id: string;
    name: string;
    email: string;
    department: string;
    position: string;
    location: string;
    location_id: string;
    avatar_url?: string;
    assets_count?: number;
    status: Employee['status'];
    join_date: string;
    exit_date?: string;
}
interface LocationRow {
    id: string;
    name: string;
    type: Location['type'];
    address?: string;
    assets_count?: number;
    employees_count?: number;
}
interface AssignmentRow {
    id: string;
    asset_id: string;
    asset_tag: string;
    asset_name: string;
    employee_id?: string;
    employee_name?: string;
    event_type?: Assignment['eventType'];
    assigned_date: string;
    return_date?: string;
    condition: AssetCondition;
    handed_over_by?: string;
    received_by?: string;
    bundle_id?: string;
    notes?: string;
}
interface AlertRow {
    id: string;
    type: Alert['type'];
    title: string;
    description: string;
    asset_id?: string;
    severity: Alert['severity'];
    is_resolved: boolean;
    created_at: string;
    updated_at: string;
}

const mapAsset = (data: AssetRow): Asset => ({
    id: data.id,
    assetTag: data.asset_tag,
    serialNumber: data.serial_number,
    name: data.name,
    brand: data.brand,
    model: data.model,
    category: data.category,
    status: data.status,
    condition: data.condition,
    location: data.location,
    locationId: data.location_id,
    assignedTo: data.assigned_to,
    assignedToId: data.assigned_to_id,
    purchaseDate: data.purchase_date,
    vendor: data.vendor,
    warrantyStart: data.warranty_start,
    warrantyEnd: data.warranty_end,
    amcStartDate: data.amc_start_date,
    amcEndDate: data.amc_end_date,
    amcContractId: data.amc_contract_id ?? undefined,
    warrantyContractId: data.warranty_contract_id ?? undefined,
    purchaseInvoiceId: data.purchase_invoice_id ?? undefined,
    notes: data.notes,
    repairVendor: data.repair_vendor,
    repairEstReturn: data.repair_est_return,
    repairNotes: data.repair_notes,
    lostReference: data.lost_reference,
    lostNotes: data.lost_notes,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
});

const mapEmployee = (data: EmployeeRow): Employee => ({
    id: data.id,
    name: data.name,
    email: data.email,
    department: data.department,
    position: data.position,
    location: data.location,
    locationId: data.location_id,
    avatarUrl: data.avatar_url,
    assetsCount: data.assets_count || 0,
    status: data.status,
    joinDate: data.join_date,
    exitDate: data.exit_date,
});

const mapLocation = (data: LocationRow): Location => ({
    id: data.id,
    name: data.name,
    type: data.type,
    address: data.address,
    assetsCount: data.assets_count || 0,
    employeesCount: data.employees_count || 0,
});

const mapAssignment = (data: AssignmentRow): Assignment => ({
    id: data.id,
    assetId: data.asset_id,
    assetTag: data.asset_tag,
    assetName: data.asset_name,
    employeeId: data.employee_id,
    employeeName: data.employee_name,
    eventType: data.event_type || 'assign',
    assignedDate: data.assigned_date,
    returnDate: data.return_date,
    condition: data.condition,
    handedOverBy: data.handed_over_by,
    receivedBy: data.received_by,
    bundleId: data.bundle_id,
    notes: data.notes,
});

const mapAlert = (data: AlertRow): Alert => ({
    id: data.id,
    type: data.type,
    title: data.title,
    description: data.description,
    assetId: data.asset_id,
    severity: data.severity,
    isResolved: data.is_resolved,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
});

// =====================================================
// ASSET COSTS (own table: readable only with "See costs" or by the people who enter them)
// =====================================================

interface AssetCostRow {
    asset_id: string;
    purchase_cost: number | null;
    repair_cost: number | null;
}

/** Costs the current user may see, by asset id. Empty for roles without access (RLS). */
async function getAssetCosts(ids?: string[]): Promise<Map<string, AssetCostRow>> {
    try {
        const rows = ids
            ? (await mapLimit(chunk(ids, 150), 3, async (part) => {
                const { data, error } = await supabase.from('asset_costs').select('asset_id, purchase_cost, repair_cost').in('asset_id', part);
                if (error) throw error;
                return (data || []) as AssetCostRow[];
            })).flat()
            : await fetchAllPages<AssetCostRow>((from, to, count) =>
                supabase.from('asset_costs').select('asset_id, purchase_cost, repair_cost', count ? { count: 'exact' } : undefined).order('asset_id').range(from, to));
        return new Map(rows.map((r) => [r.asset_id, r]));
    } catch {
        return new Map();
    }
}

const withCosts = (asset: Asset, costs: Map<string, AssetCostRow>): Asset => {
    const c = costs.get(asset.id);
    return c ? { ...asset, purchaseCost: c.purchase_cost ?? undefined, repairCost: c.repair_cost ?? undefined } : asset;
};

/** Writes only the cost fields present in `patch`. */
async function saveAssetCosts(assetId: string, patch: { purchaseCost?: number | null; repairCost?: number | null }) {
    const row: Record<string, unknown> = { asset_id: assetId, updated_at: new Date().toISOString() };
    // undefined = not provided (leave as is); null = clear.
    if (patch.purchaseCost !== undefined) row.purchase_cost = patch.purchaseCost;
    if (patch.repairCost !== undefined) row.repair_cost = patch.repairCost;
    if (Object.keys(row).length === 2) return;
    const { error } = await supabase.from('asset_costs').upsert(row, { onConflict: 'asset_id' });
    if (error) throw error;
}

// =====================================================
// ASSET OPERATIONS
// =====================================================

export async function getAssets(): Promise<Asset[]> {
    const rows = await fetchAllPages((from, to, count) =>
        supabase
            .from('assets')
            .select('*', count ? { count: 'exact' } : undefined)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to));
    const costs = await getAssetCosts();
    return rows.map((r) => withCosts(mapAsset(r), costs));
}

async function getAssetById(id: string): Promise<Asset | null> {
    const { data, error } = await supabase
        .from('assets')
        .select('*')
        .eq('id', id)
        .single();

    if (error) throw error;
    return data ? withCosts(mapAsset(data), await getAssetCosts([id])) : null;
}

export async function createAsset(asset: Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>): Promise<Asset> {
    const { data, error } = await supabase
        .from('assets')
        .insert([{
            asset_tag: asset.assetTag,
            serial_number: asset.serialNumber,
            name: asset.name,
            brand: asset.brand,
            model: asset.model,
            category: asset.category,
            status: asset.status,
            condition: asset.condition,
            location: asset.location,
            location_id: asset.locationId,
            assigned_to: asset.assignedTo,
            assigned_to_id: asset.assignedToId,
            purchase_date: asset.purchaseDate,
            vendor: asset.vendor,
            warranty_start: asset.warrantyStart,
            warranty_end: asset.warrantyEnd,
            amc_start_date: asset.amcStartDate,
            amc_end_date: asset.amcEndDate,
            purchase_invoice_id: asset.purchaseInvoiceId,
            notes: asset.notes,
            repair_vendor: asset.repairVendor,
            repair_est_return: asset.repairEstReturn,
            repair_notes: asset.repairNotes,
            lost_reference: asset.lostReference,
            lost_notes: asset.lostNotes,
        }])
        .select()
        .single();

    if (error) {
        // Unique-constraint hits (23505) become a message the user can act on.
        if (error.code === '23505') {
            throw new Error(error.message.includes('serial_number')
                ? 'An asset with this serial number already exists.'
                : 'An asset with this asset tag already exists.');
        }
        throw error;
    }
    const created = mapAsset(data);
    if (asset.purchaseCost != null || asset.repairCost != null) {
        await saveAssetCosts(created.id, { purchaseCost: asset.purchaseCost, repairCost: asset.repairCost });
    }
    return { ...created, purchaseCost: asset.purchaseCost, repairCost: asset.repairCost };
}

export async function updateAsset(id: string, updates: Partial<Asset>): Promise<Asset> {
    const { data, error } = await supabase
        .from('assets')
        .update({
            asset_tag: updates.assetTag,
            serial_number: updates.serialNumber,
            name: updates.name,
            brand: updates.brand,
            model: updates.model,
            category: updates.category,
            status: updates.status,
            condition: updates.condition,
            location: updates.location,
            location_id: updates.locationId,
            assigned_to: updates.assignedTo,
            assigned_to_id: updates.assignedToId,
            purchase_date: updates.purchaseDate,
            vendor: updates.vendor,
            warranty_start: updates.warrantyStart,
            warranty_end: updates.warrantyEnd,
            amc_start_date: updates.amcStartDate,
            amc_end_date: updates.amcEndDate,
            purchase_invoice_id: updates.purchaseInvoiceId,
            notes: updates.notes,
            repair_vendor: updates.repairVendor,
            repair_est_return: updates.repairEstReturn,
            repair_notes: updates.repairNotes,
            lost_reference: updates.lostReference,
            lost_notes: updates.lostNotes,
        })
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    const costPatch: { purchaseCost?: number | null; repairCost?: number | null } = {};
    if (updates.purchaseCost !== undefined) costPatch.purchaseCost = updates.purchaseCost;
    if (updates.repairCost !== undefined) costPatch.repairCost = updates.repairCost;
    await saveAssetCosts(id, costPatch);
    return withCosts(mapAsset(data), await getAssetCosts([id]));
}

export async function deleteAsset(id: string): Promise<void> {
    const { error } = await supabase
        .from('assets')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

// =====================================================
// BULK ASSET OPERATIONS
// =====================================================

// Applies the same field(s) to every asset in `ids` in a single round trip.
// Only intended for simple, side-effect-free field changes (location, category,
// vendor, AMC dates, or clearing assignment when marking available). Status
// transitions that need an assignment-log entry (assign, lost) go through their
// own bulk functions below instead, so the assignment history / employee asset
// counts stay correct.
export async function bulkUpdateAssets(ids: string[], updates: Partial<Asset>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if ('status' in updates) payload.status = updates.status;
    if ('category' in updates) payload.category = updates.category;
    if ('location' in updates) payload.location = updates.location;
    if ('locationId' in updates) payload.location_id = updates.locationId;
    if ('vendor' in updates) payload.vendor = updates.vendor;
    if ('amcStartDate' in updates) payload.amc_start_date = updates.amcStartDate;
    if ('amcEndDate' in updates) payload.amc_end_date = updates.amcEndDate;
    if ('assignedTo' in updates) payload.assigned_to = updates.assignedTo;
    if ('assignedToId' in updates) payload.assigned_to_id = updates.assignedToId;

    // Chunked: thousands of ids in one ?id=in.(...) URL exceed request-line limits.
    for (const part of chunk(ids, 150)) {
        const { error } = await supabase.from('assets').update(payload).in('id', part);
        if (error) throw error;
    }
}

export async function deleteAssets(ids: string[]): Promise<void> {
    for (const part of chunk(ids, 150)) {
        const { error } = await supabase.from('assets').delete().in('id', part);
        if (error) throw error;
    }
}

// Reuses markLost per asset so each one gets its own assignment-log "lost" entry,
// exactly like the single-asset flow (see LostAssetDialog).
export async function bulkMarkAssetsLost(ids: string[], { reference, notes }: { reference?: string; notes?: string }): Promise<void> {
    await mapLimit(ids, 6, (assetId) => markLost({ assetId, reference, notes }));
}

export async function returnAsset({
    assetId,
    condition,
    receivedBy,
    notes,
    locationId,
    locationName,
}: {
    assetId: string;
    condition: AssetCondition;
    receivedBy?: string;
    notes?: string;
    locationId?: string;
    locationName?: string;
}): Promise<void> {
    // 1. Update asset status, condition and location
    const updateData: Record<string, unknown> = {
        status: 'available',
        assigned_to: null,
        assigned_to_id: null,
        condition,
    };

    if (locationId) updateData.location_id = locationId;
    if (locationName) updateData.location = locationName;

    const { error: assetError } = await supabase
        .from('assets')
        .update(updateData)
        .eq('id', assetId);

    if (assetError) throw assetError;

    // 2. Close out the active assignment with return details
    const { error: assignmentError } = await supabase
        .from('assignments')
        .update({
            event_type: 'return',
            return_date: new Date().toISOString(),
            condition,
            received_by: receivedBy,
            notes,
        })
        .eq('asset_id', assetId)
        .is('return_date', null);

    if (assignmentError) throw assignmentError;
}

// =====================================================
// BUNDLE ASSIGNMENT
// =====================================================

export async function assignAssetsBundle({
    assetIds,
    employeeId,
    handoverDate,
    handedOverBy,
    condition,
    notes,
}: {
    assetIds: string[];
    employeeId: string;
    handoverDate: string;
    handedOverBy?: string;
    condition: AssetCondition;
    notes?: string;
}): Promise<void> {
    const [{ data: employeeRow, error: employeeError }, { data: assetRows, error: assetsError }] = await Promise.all([
        supabase.from('employees').select('*').eq('id', employeeId).single(),
        supabase.from('assets').select('*').in('id', assetIds),
    ]);

    if (employeeError) throw employeeError;
    if (assetsError) throw assetsError;

    const employee = mapEmployee(employeeRow);
    const assets = (assetRows || []).map(mapAsset);
    const bundleId = crypto.randomUUID();

    const { error: updateError } = await supabase
        .from('assets')
        .update({
            status: 'assigned',
            assigned_to: employee.name,
            assigned_to_id: employee.id,
            location: employee.location,
            location_id: employee.locationId,
            condition,
        })
        .in('id', assetIds);

    if (updateError) throw updateError;

    await createAssignments(assets.map(asset => ({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        employeeId: employee.id,
        employeeName: employee.name,
        eventType: 'assign',
        assignedDate: handoverDate,
        condition,
        handedOverBy,
        bundleId,
        notes,
    })));
}

// =====================================================
// REPAIR WORKFLOW
// =====================================================

export async function startRepair({
    assetId,
    vendor,
    estReturn,
    cost,
    notes,
}: {
    assetId: string;
    vendor: string;
    estReturn?: string;
    cost?: number;
    notes?: string;
}): Promise<void> {
    const asset = await getAssetById(assetId);
    if (!asset) throw new Error('Asset not found');

    const { error: assetError } = await supabase
        .from('assets')
        .update({
            status: 'repair',
            repair_vendor: vendor,
            repair_est_return: estReturn,
            repair_notes: notes,
        })
        .eq('id', assetId);

    if (assetError) throw assetError;
    if (cost != null) await saveAssetCosts(assetId, { repairCost: cost });

    await createAssignment({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        eventType: 'repair_start',
        assignedDate: new Date().toISOString(),
        condition: asset.condition,
        notes: [vendor && `Vendor: ${vendor}`, notes].filter(Boolean).join(' - '),
    });
}

export async function endRepair({
    assetId,
    condition,
    notes,
}: {
    assetId: string;
    condition: AssetCondition;
    notes?: string;
}): Promise<void> {
    const asset = await getAssetById(assetId);
    if (!asset) throw new Error('Asset not found');

    const { error: assetError } = await supabase
        .from('assets')
        .update({
            status: 'available',
            condition,
            repair_vendor: null,
            repair_est_return: null,
            repair_notes: null,
        })
        .eq('id', assetId);

    if (assetError) throw assetError;
    await saveAssetCosts(assetId, { repairCost: null }).catch(() => undefined);

    await createAssignment({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        eventType: 'repair_end',
        assignedDate: new Date().toISOString(),
        condition,
        notes,
    });
}

// =====================================================
// LOST / FOUND WORKFLOW
// =====================================================

export async function markLost({
    assetId,
    reference,
    notes,
}: {
    assetId: string;
    reference?: string;
    notes?: string;
}): Promise<void> {
    const asset = await getAssetById(assetId);
    if (!asset) throw new Error('Asset not found');

    const { error: assetError } = await supabase
        .from('assets')
        .update({
            status: 'lost',
            lost_reference: reference,
            lost_notes: notes,
        })
        .eq('id', assetId);

    if (assetError) throw assetError;

    await createAssignment({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        eventType: 'lost',
        assignedDate: new Date().toISOString(),
        condition: asset.condition,
        notes: [reference && `Reference: ${reference}`, notes].filter(Boolean).join(' - '),
    });
}

export async function markFound({
    assetId,
    condition,
    notes,
}: {
    assetId: string;
    condition: AssetCondition;
    notes?: string;
}): Promise<void> {
    const asset = await getAssetById(assetId);
    if (!asset) throw new Error('Asset not found');

    const { error: assetError } = await supabase
        .from('assets')
        .update({
            status: 'available',
            condition,
            lost_reference: null,
            lost_notes: null,
        })
        .eq('id', assetId);

    if (assetError) throw assetError;

    await createAssignment({
        assetId: asset.id,
        assetTag: asset.assetTag,
        assetName: asset.name,
        eventType: 'found',
        assignedDate: new Date().toISOString(),
        condition,
        notes,
    });
}

// =====================================================
// OFFBOARDING
// =====================================================

export async function offboardEmployee({ id, exitDate }: { id: string; exitDate: string }): Promise<Employee> {
    return updateEmployee(id, { status: 'offboarded', exitDate });
}


// =====================================================
// EMPLOYEE OPERATIONS
// =====================================================

export async function getEmployees(): Promise<Employee[]> {
    const rows = await fetchAllPages((from, to, count) =>
        supabase
            .from('employees')
            .select('*', count ? { count: 'exact' } : undefined)
            .order('name', { ascending: true })
            .order('id')
            .range(from, to));
    return rows.map(mapEmployee);
}

export async function createEmployee(employee: Omit<Employee, 'id' | 'assetsCount'>): Promise<Employee> {
    const { data, error } = await supabase
        .from('employees')
        .insert([{
            name: employee.name,
            email: employee.email,
            department: employee.department,
            position: employee.position,
            location: employee.location,
            location_id: employee.locationId,
            avatar_url: employee.avatarUrl,
            status: employee.status,
            join_date: employee.joinDate,
            exit_date: employee.exitDate,
        }])
        .select()
        .single();

    if (error) throw error;
    return mapEmployee(data);
}

export async function updateEmployee(id: string, updates: Partial<Employee>): Promise<Employee> {
    const { data, error } = await supabase
        .from('employees')
        .update({
            name: updates.name,
            email: updates.email,
            department: updates.department,
            position: updates.position,
            location: updates.location,
            location_id: updates.locationId,
            avatar_url: updates.avatarUrl,
            status: updates.status,
            join_date: updates.joinDate,
            exit_date: updates.exitDate,
        })
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    return mapEmployee(data);
}

// =====================================================
// BULK EMPLOYEE OPERATIONS
// =====================================================

export async function bulkUpdateEmployees(ids: string[], updates: Partial<Employee>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if ('status' in updates) payload.status = updates.status;
    if ('department' in updates) payload.department = updates.department;
    if ('location' in updates) payload.location = updates.location;
    if ('locationId' in updates) payload.location_id = updates.locationId;

    for (const part of chunk(ids, 150)) {
        const { error } = await supabase.from('employees').update(payload).in('id', part);
        if (error) throw error;
    }
}

export async function deleteEmployees(ids: string[]): Promise<void> {
    for (const part of chunk(ids, 150)) {
        const { error } = await supabase.from('employees').delete().in('id', part);
        if (error) throw error;
    }
}

// Mirrors OffboardEmployeeDialog's single-employee flow for each employee: return
// any assets currently assigned to them, then mark them offboarded.
export async function bulkOffboardEmployees(ids: string[], exitDate: string): Promise<void> {
    const { data: locationRows } = await supabase.from('locations').select('*').eq('name', 'Core Office').limit(1);
    const coreOffice = locationRows && locationRows[0] ? mapLocation(locationRows[0]) : undefined;

    const assetRows = (await mapLimit(chunk(ids, 150), 3, (part) =>
        fetchAllPages((from, to, count) =>
            supabase
                .from('assets')
                .select('*', count ? { count: 'exact' } : undefined)
                .eq('status', 'assigned')
                .in('assigned_to_id', part)
                .order('id')
                .range(from, to)))).flat();

    const activeAssets = assetRows.map(mapAsset);

    await mapLimit(activeAssets, 6, (asset) => returnAsset({
        assetId: asset.id,
        condition: asset.condition,
        receivedBy: 'IT (Bulk Offboarding)',
        notes: `Collected as part of bulk offboarding.`,
        locationId: coreOffice?.id,
        locationName: coreOffice?.name,
    }));

    await mapLimit(ids, 6, (id) => offboardEmployee({ id, exitDate }));
}

// =====================================================
// LOCATION OPERATIONS
// =====================================================

export async function getLocations(): Promise<Location[]> {
    const rows = await fetchAllPages((from, to, count) =>
        supabase
            .from('locations')
            .select('*', count ? { count: 'exact' } : undefined)
            .order('name', { ascending: true })
            .order('id')
            .range(from, to));
    return rows.map(mapLocation);
}

export async function createLocation(location: Omit<Location, 'id' | 'assetsCount' | 'employeesCount'>): Promise<Location> {
    const { data, error } = await supabase
        .from('locations')
        .insert([{
            name: location.name,
            type: location.type,
            address: location.address,
        }])
        .select()
        .single();

    if (error) throw error;
    return mapLocation(data);
}

export async function updateLocation(id: string, updates: Partial<Location>): Promise<Location> {
    const { data, error } = await supabase
        .from('locations')
        .update({
            name: updates.name,
            type: updates.type,
            address: updates.address,
        })
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    return mapLocation(data);
}

export async function deleteLocation(id: string): Promise<void> {
    const { error } = await supabase
        .from('locations')
        .delete()
        .eq('id', id);

    if (error) throw error;
}

// =====================================================
// ASSIGNMENT OPERATIONS
// =====================================================

export async function getAssignments(): Promise<Assignment[]> {
    const rows = await fetchAllPages((from, to, count) =>
        supabase
            .from('assignments')
            .select('*', count ? { count: 'exact' } : undefined)
            .order('assigned_date', { ascending: false })
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to));
    return rows.map(mapAssignment);
}

export async function getAssignmentsByAssetId(assetId: string): Promise<Assignment[]> {
    const { data, error } = await supabase
        .from('assignments')
        .select('*')
        .eq('asset_id', assetId)
        .order('assigned_date', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapAssignment);
}

async function createAssignment(assignment: Omit<Assignment, 'id'>): Promise<Assignment> {
    const { data, error } = await supabase
        .from('assignments')
        .insert([{
            asset_id: assignment.assetId,
            asset_tag: assignment.assetTag,
            asset_name: assignment.assetName,
            employee_id: assignment.employeeId,
            employee_name: assignment.employeeName,
            event_type: assignment.eventType || 'assign',
            assigned_date: assignment.assignedDate,
            return_date: assignment.returnDate,
            condition: assignment.condition,
            handed_over_by: assignment.handedOverBy,
            received_by: assignment.receivedBy,
            bundle_id: assignment.bundleId,
            notes: assignment.notes,
        }])
        .select()
        .single();

    if (error) throw error;
    return mapAssignment(data);
}

async function createAssignments(assignments: Omit<Assignment, 'id'>[]): Promise<Assignment[]> {
    const { data, error } = await supabase
        .from('assignments')
        .insert(assignments.map(assignment => ({
            asset_id: assignment.assetId,
            asset_tag: assignment.assetTag,
            asset_name: assignment.assetName,
            employee_id: assignment.employeeId,
            employee_name: assignment.employeeName,
            event_type: assignment.eventType || 'assign',
            assigned_date: assignment.assignedDate,
            return_date: assignment.returnDate,
            condition: assignment.condition,
            handed_over_by: assignment.handedOverBy,
            received_by: assignment.receivedBy,
            bundle_id: assignment.bundleId,
            notes: assignment.notes,
        })))
        .select();

    if (error) throw error;
    return (data || []).map(mapAssignment);
}

// =====================================================
// ALERT OPERATIONS
// =====================================================

export async function getAlerts(): Promise<Alert[]> {
    const rows = await fetchAllPages((from, to, count) =>
        supabase
            .from('alerts')
            .select('*', count ? { count: 'exact' } : undefined)
            .eq('is_resolved', false)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, to));
    return rows.map(mapAlert);
}

export async function resolveAlert(id: string): Promise<void> {
    const { error } = await supabase
        .from('alerts')
        .update({ is_resolved: true })
        .eq('id', id);

    if (error) throw error;
}

// =====================================================
// SETTINGS OPERATIONS
// =====================================================

export const DEFAULT_DEPARTMENTS = [
    "Business Development",
    "Customer Experience",
    "Ecommerce",
    "Finance & Accounts",
    "Brand & Design",
    "Operations",
    "Technology",
    "Management",
];

const DEFAULT_SETTINGS = {
    orgName: "School Style Supplies Pvt. Ltd. (KOTU)",
    tagPrefix: "AST-",
    currency: "INR",
    timezone: "UTC",
    notifications: {
        warrantyAlerts: true,
        assignmentNotifications: true,
        lowStockAlerts: false,
        emailDigest: true
    },
    categories: ["Laptops", "Desktops", "Phones", "Tablets", "Monitors", "Accessories"],
    departments: DEFAULT_DEPARTMENTS,
    roles: [
        { name: "Super Admin", description: "Full access to all features" },
        { name: "IT Admin", description: "Manage assets, assignments, and reports" },
        { name: "Warehouse Operator", description: "Issue/receive assets, update status" },
        { name: "Employee", description: "View own assigned assets" },
        { name: "Auditor", description: "Read-only access to reports" }
    ]
};

export type AppSettings = typeof DEFAULT_SETTINGS;

export async function getSettings(): Promise<AppSettings> {
    const { data, error } = await supabase
        .from('app_settings')
        .select('*')
        .limit(1)
        .maybeSingle(); // maybeSingle returns null instead of error for 0 rows

    if (error) throw error;
    if (!data?.config) return DEFAULT_SETTINGS;
    // Rows saved before departments were configurable have no list yet.
    return { ...data.config, departments: data.config.departments ?? DEFAULT_DEPARTMENTS };
}

export async function updateSettings(config: AppSettings): Promise<AppSettings> {
    // First check if a row exists
    const { data: existing } = await supabase
        .from('app_settings')
        .select('id')
        .limit(1)
        .single();

    if (existing) {
        const { data, error } = await supabase
            .from('app_settings')
            .update({ config, updated_at: new Date().toISOString() })
            .eq('id', existing.id)
            .select()
            .single();
        if (error) throw error;
        return data.config;
    } else {
        const { data, error } = await supabase
            .from('app_settings')
            .insert([{ config }])
            .select()
            .single();
        if (error) throw error;
        return data.config;
    }
}
