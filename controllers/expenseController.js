const Expense = require('../models/Expense');

// @desc    Get all expenses for user
// @route   GET /api/expenses
const getExpenses = async (req, res) => {
  try {
    const { category, startDate, endDate, search, sortBy = 'date', order = 'desc', page = 1, limit = 50 } = req.query;
    
    const filter = { user: req.user.id };
    
    if (category && category !== 'All') filter.category = category;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate);
      if (endDate) filter.date.$lte = new Date(endDate);
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { notes: { $regex: search, $options: 'i' } }
      ];
    }

    const sortOrder = order === 'asc' ? 1 : -1;
    const sortOptions = { [sortBy]: sortOrder };

    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [expenses, total] = await Promise.all([
      Expense.find(filter).sort(sortOptions).skip(skip).limit(parseInt(limit)),
      Expense.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: expenses,
      pagination: { total, page: parseInt(page), limit: parseInt(limit), pages: Math.ceil(total / parseInt(limit)) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch expenses.' });
  }
};

// @desc    Create expense
// @route   POST /api/expenses
const createExpense = async (req, res) => {
  try {
    const { title, amount, category, date, notes } = req.body;
    
    const expense = await Expense.create({
      user: req.user.id,
      title, amount, category,
      date: date || new Date(),
      notes
    });

    res.status(201).json({ success: true, message: 'Expense created', data: expense });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(e => e.message);
      return res.status(400).json({ success: false, message: messages[0] });
    }
    res.status(500).json({ success: false, message: 'Failed to create expense.' });
  }
};

// @desc    Update expense
// @route   PUT /api/expenses/:id
const updateExpense = async (req, res) => {
  try {
    const expense = await Expense.findOne({ _id: req.params.id, user: req.user.id });
    
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    const { title, amount, category, date, notes } = req.body;
    Object.assign(expense, { title, amount, category, date, notes });
    await expense.save();

    res.json({ success: true, message: 'Expense updated', data: expense });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map(e => e.message);
      return res.status(400).json({ success: false, message: messages[0] });
    }
    res.status(500).json({ success: false, message: 'Failed to update expense.' });
  }
};

// @desc    Delete expense
// @route   DELETE /api/expenses/:id
const deleteExpense = async (req, res) => {
  try {
    const expense = await Expense.findOneAndDelete({ _id: req.params.id, user: req.user.id });
    
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found.' });
    }

    res.json({ success: true, message: 'Expense deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete expense.' });
  }
};

// @desc    Get analytics data
// @route   GET /api/expenses/analytics
const getAnalytics = async (req, res) => {
  try {
    const userId = req.user.id;
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    // Monthly total
    const monthlyTotal = await Expense.aggregate([
      { $match: { user: userId, date: { $gte: startOfMonth } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    // Yearly total
    const yearlyTotal = await Expense.aggregate([
      { $match: { user: userId, date: { $gte: startOfYear } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    // Category breakdown (this month)
    const categoryBreakdown = await Expense.aggregate([
      { $match: { user: userId, date: { $gte: startOfMonth } } },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } }
    ]);

    // Monthly trend (last 12 months)
    const monthlyTrend = await Expense.aggregate([
      { $match: { user: userId, date: { $gte: new Date(now.getFullYear() - 1, now.getMonth(), 1) } } },
      {
        $group: {
          _id: { year: { $year: '$date' }, month: { $month: '$date' } },
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]);

    // Recent transactions
    const recentTransactions = await Expense.find({ user: userId })
      .sort({ date: -1 })
      .limit(5);

    res.json({
      success: true,
      data: {
        monthlyTotal: monthlyTotal[0]?.total || 0,
        yearlyTotal: yearlyTotal[0]?.total || 0,
        categoryBreakdown,
        monthlyTrend,
        recentTransactions
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch analytics.' });
  }
};

module.exports = { getExpenses, createExpense, updateExpense, deleteExpense, getAnalytics };
