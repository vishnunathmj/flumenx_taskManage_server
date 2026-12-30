const mongoose = require('mongoose');
const Task = require('../models/taskModel');

const taskFields = ['title', 'description', 'status', 'priority', 'dueDate', 'subtasks'];
const getTaskInput = (body) => {
  const data = {};
  taskFields.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(body, field)) data[field] = body[field];
  });
  if (data.dueDate === '') data.dueDate = null;
  return data;
};

const listTasks = async (req, res) => {
  try {
    const query = { user: req.user.id };
    if (req.query.status) query.status = req.query.status;
    if (req.query.priority) query.priority = req.query.priority;
    if (req.query.search?.trim()) query.title = { $regex: req.query.search.trim(), $options: 'i' };
    const tasks = await Task.find(query).sort({ createdAt: -1 });
    return res.json({ success: true, data: { tasks } });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not load tasks' });
  }
};

const createTask = async (req, res) => {
  try {
    const data = getTaskInput(req.body);
    if (!data.title?.trim()) {
      return res.status(400).json({ success: false, message: 'Task title is required' });
    }
    const task = await Task.create({ ...data, title: data.title.trim(), user: req.user.id });
    return res.status(201).json({ success: true, data: { task } });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Could not create task' });
  }
};

const findOwnedTask = (id, userId) => {
  if (!mongoose.isValidObjectId(id)) return null;
  return Task.findOne({ _id: id, user: userId });
};

const getTask = async (req, res) => {
  try {
    const task = await findOwnedTask(req.params.id, req.user.id);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    return res.json({ success: true, data: { task } });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not load task' });
  }
};

const updateTask = async (req, res) => {
  try {
    const data = getTaskInput(req.body);
    if (data.title !== undefined && !data.title.trim()) {
      return res.status(400).json({ success: false, message: 'Task title is required' });
    }
    const task = await findOwnedTask(req.params.id, req.user.id);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    Object.assign(task, data);
    await task.save();
    return res.json({ success: true, data: { task } });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message || 'Could not update task' });
  }
};

const deleteTask = async (req, res) => {
  try {
    const task = await findOwnedTask(req.params.id, req.user.id);
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });
    await task.deleteOne();
    return res.json({ success: true, message: 'Task deleted' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Could not delete task' });
  }
};

module.exports = { listTasks, createTask, getTask, updateTask, deleteTask };
