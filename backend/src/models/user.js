import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: [true, 'Username is required'],
            trim: true,
        },
        email: {
            type: String,
            required: [true, 'Email is required'],
            unique: true,
            lowercase: true,
            trim: true,
        },
        userRole: {
            type: String,
            enum: ['user', 'admin'],
            default: 'user',
        },
        password: {
            type: String,
            required: [true, 'Password is required'],
            select: false, // never returned by default queries
        },
    }
)

// Hashing the password before saving
userSchema.pre('save', async function () {
    if (!this.isModified('password')) return
    this.password = await bcrypt.hash(this.password, 10)
})

// Comparing password with hashed one
userSchema.methods.comparePassword = function (candidate) {
    return bcrypt.compare(candidate, this.password)
}

const User = mongoose.model('User', userSchema)

export default User