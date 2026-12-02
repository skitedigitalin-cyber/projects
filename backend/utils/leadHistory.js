const mongoose = require('mongoose');

const stageFields = ['leadStatus', 'leadStage', 'callStatus'];
const trainingFields = ['callStatus', 'followUpStatus', 'followUpAction', 'dealClosed'];

function changes(previous, values, fields, at = new Date()) {
    return fields.filter(field => Object.hasOwn(values, field) && (previous[field] || '') !== (values[field] || ''))
        .map(field => ({ field, from: previous[field] || '', to: values[field] || '', at }));
}

function historySchema(schema) {
    schema.add({ pipelineHistory: { type: [new mongoose.Schema({
        field: String, from: String, to: String, at: Date
    }, { _id: false })], default: undefined, select: false } });
    schema.set('toJSON', { transform(doc, result) { delete result.pipelineHistory; return result; } });
}

module.exports = { changes, historySchema, stageFields, trainingFields };
