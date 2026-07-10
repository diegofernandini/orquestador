class UserService {
  constructor() {
    if (!UserService.instance) {
      this.userModel = require('../models/UserModel');
      UserService.instance = this;
    }
    return UserService.instance;
  }

  async getUserById(userId) {
    try {
      const user = await this.userModel.findById(userId);
      return user;
    } catch (error) {
      throw new Error('Error fetching user by ID');
    }
  }
}

const userServiceInstance = new UserService();
module.exports = userServiceInstance;
