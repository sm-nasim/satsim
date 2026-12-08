import { normalizeConfiguration } from '../configLoader.js';

// Version 2 stores editor-space component positions. Runtime systems subtract
// CG exactly once. The STL is source geometry; model pose/scale live in JSON.
export function importEditorConfiguration(input) {
    const data = normalizeConfiguration(JSON.parse(JSON.stringify(input)));
    let legacyEditorModel = input.legacyEditorModel;
    let legacyFeatureHistoryRestored = input.legacyFeatureHistoryRestored === true;
    if (input.editorFormatVersion !== 2) {
        legacyEditorModel = data.model;
        const cg = data.spacecraftProperties.centerOfMass || { x: 0, y: 0, z: 0 };
        const offset = { x: Number(cg.x) || 0, y: Number(cg.y) || 0, z: Number(cg.z) || 0 };
        // The old editor baked -CG into STL vertices and subtracted it from
        // object-form positions. Thruster arrays kept their editor coordinates
        // because the old exporter only wrote x/y/z properties.
        for (const component of [...data.cameras, ...data.lamps.lamps, ...data.reactionwheels.wheels]) {
            if (component.position) {
                component.position.x = Number(component.position.x) + offset.x;
                component.position.y = Number(component.position.y) + offset.y;
                component.position.z = Number(component.position.z) + offset.z;
            }
        }
        data.model = {
            position: offset,
            quaternion: { x: 0, y: 0, z: 0, w: 1 },
            scale: { x: 1, y: 1, z: 1 },
            features: JSON.parse(JSON.stringify(legacyEditorModel?.features || []))
        };
        // ModelTab derives a compensating base pose from the saved final pose.
        // History stays visible/editable without moving the simulator-ready STL.
        legacyFeatureHistoryRestored = true;
    }
    if (!legacyFeatureHistoryRestored && legacyEditorModel) {
        // Recover history hidden by the first v2 migration, preserving any new
        // features added since then. Derive a fresh base from the current pose.
        data.model = { ...data.model,
            features: [...(legacyEditorModel.features || []), ...(data.model?.features || [])]
                .map((feature, id) => ({ ...feature, id }))
        };
        delete data.model.basePosition;
        delete data.model.baseQuaternion;
        legacyFeatureHistoryRestored = true;
    }
    return {
        editorFormatVersion: 2,
        legacyEditorModel,
        legacyFeatureHistoryRestored,
        spacecraftProperties: data.spacecraftProperties,
        model: data.model || { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, features: [] },
        cameras: { cameras: data.cameras }, cmg: data.cmg,
        lamps: data.lamps, reactionwheels: data.reactionwheels, thrusters: data.thrusters
    };
}

export function exportEditorConfiguration(data) {
    return JSON.parse(JSON.stringify({
        editorFormatVersion: 2,
        legacyEditorModel: data.legacyEditorModel,
        legacyFeatureHistoryRestored: data.legacyFeatureHistoryRestored,
        spacecraftProperties: data.spacecraftProperties,
        model: { ...data.model, geometryFrame: 'source' },
        cameras: data.cameras.cameras, cmg: data.cmg,
        lamps: data.lamps.lamps, reactionwheels: data.reactionwheels.wheels,
        thrusters: data.thrusters.thrusters
    }));
}
